const {
    OPERATIONS,
    DRIVER,
    CUSTOMER,
    id,
    string,
    bool,
    number,
    integer,
    dateTime,
    nullableDateTime,
    nullableId,
    enumOf,
    arrayOf,
    object,
    schemaRef,
    pathId,
    queryParameter,
    pagination,
    operation
} = require("../fleetHelpers")

const latitude = {
    type: "number",
    minimum: -90,
    maximum: 90,
    example: 10.1076
}

const longitude = {
    type: "number",
    minimum: -180,
    maximum: 180,
    example: 76.3516
}

const telemetry = {

    speedKmph: {
        type: "number",
        minimum: 0,
        maximum: 300,
        nullable: true,
        example: 35
    },

    heading: {
        type: "number",
        minimum: 0,
        maximum: 360,
        exclusiveMaximum: true,
        nullable: true,
        example: 90
    },

    accuracyMeters: {
        ...number,
        nullable: true,
        example: 5
    },

    altitudeMeters: {
        type: "number",
        nullable: true
    }
}

const trackingStatuses = [
    "live",
    "delayed",
    "stale",
    "no_data",
    "inactive"
]

const locationFields = {

    _id: id,
    companyId: id,
    driverId: id,
    vehicleId: id,
    tripId: id,

    location: schemaRef("GeoPoint"),

    ...telemetry,

    recordedAt: dateTime,
    receivedAt: dateTime,
    createdAt: dateTime,

    source: enumOf([
        "mobile",
        "gps_device",
        "manual"
    ])
}

const privateLocationFields = {

    gpsLocationId: id,

    latitude,

    longitude,

    recordedAt: dateTime
}

const vehicleFields = {

    _id: id,

    registrationNumber: string,

    vehicleType: string,

    manufacturer: string,

    model: string,

    availabilityStatus: string,

    isActive: bool,

    odometerKm: number
}

const tripFields = {

    _id: id,

    tripNumber: string,

    driverId: id,

    status: string,

    isActive: bool,

    startedAt: nullableDateTime,

    completedAt: nullableDateTime,

    failedAt: nullableDateTime
}

const schemas = {

    Coordinate: object({
        latitude,
        longitude
    }, ["latitude", "longitude"], true),

    RecordGPSRequest: object({

        latitude,

        longitude,

        ...telemetry,

        recordedAt: {
            ...dateTime,
            description:
                "Time recorded by the device. Must include timezone, " +
                "cannot be older than 5 minutes or more than 30 seconds in the future."
        }

    }, [
        "latitude",
        "longitude",
        "recordedAt"
    ], true),

    GPSLocation:
        object(locationFields),

    GPSLocationDetails: object({

        ...locationFields,

        latitude,

        longitude
    }),

    PrivateGPSLocation:
        object(privateLocationFields),

    DriverGPSLocation: object({

        ...privateLocationFields,

        tripId: id,

        vehicleId: id,

        speedKmph: telemetry.speedKmph,

        heading: telemetry.heading,

        accuracyMeters: telemetry.accuracyMeters
    }),

    TrackingReliability: object({

        trackingStatus:
            enumOf(trackingStatuses),

        trackingActive: bool,

        isStale: bool,

        ageSeconds: {
            ...integer,
            nullable: true
        },

        lastRecordedAt: nullableDateTime,

        evaluatedAt: dateTime,

        liveThresholdSeconds: {
            ...integer,
            example: 30
        },

        staleThresholdSeconds: {
            ...integer,
            example: 120
        }
    })
}

const tracking =
    schemaRef("TrackingReliability")

const vehicleId = pathId(
    "vehicleId",
    "Vehicle ID"
)

const deliveryId = pathId(
    "deliveryId",
    "Customer-owned delivery ID"
)

const historyParameters = [

    queryParameter(
        "tripId",
        "Filter by vehicle's trip ID",
        id
    ),

    queryParameter(
        "from",
        "Inclusive starting ISO timestamp",
        dateTime
    ),

    queryParameter(
        "to",
        "Inclusive ending ISO timestamp",
        dateTime
    ),

    queryParameter(
        "page",
        "Page number",
        {
            type: "integer",
            minimum: 1,
            maximum: 10000,
            default: 1
        }
    ),

    queryParameter(
        "limit",
        "Records per page",
        {
            type: "integer",
            minimum: 1,
            maximum: 100,
            default: 50
        }
    ),

    queryParameter(
        "sort",
        "Chronological sorting",
        {
            ...enumOf(["oldest", "newest"]),
            default: "oldest"
        }
    )
]

const op = (
    roles,
    operationId,
    summary,
    properties,
    options = {}
) => operation(
    "GPS Tracking",
    roles,
    operationId,
    summary,
    properties,
    {
        message: true,
        ...options
    }
)

const recordLocation = op(

    DRIVER,

    "recordGPSLocation",

    "Record driver's GPS location",

    {
        duplicate: bool,

        gpsLocation:
            schemaRef("GPSLocation"),

        tracking
    },

    {
        status: 201,

        body: "RecordGPSRequest",

        conflict: true,

        description:
            "Requires an active in-progress trip. " +
            "Trip, company, vehicle and driver identities are derived on the server. " +
            "Identical duplicate submissions return 200 without rebroadcasting. " +
            "Do not submit tripId, driverId, vehicleId or companyId."
    }
)

recordLocation.responses[200] = {

    ...recordLocation.responses[201],

    description:
        "Identical GPS record already exists"
}

const driverLocation = op(

    DRIVER,

    "getDriverTripLocation",

    "Get driver's own active trip GPS location",

    {
        hasActiveTrip: bool,

        hasLocation: bool,

        tripId: nullableId,

        latestLocation: {
            ...schemas.DriverGPSLocation,
            nullable: true
        },

        tracking
    },

    {
        description:
            "Returns null when the driver has no available active trip location."
    }
)

// tripNumber is returned only when an active trip exists.

driverLocation.responses[200]
    .content["application/json"]
    .schema.properties.tripNumber = string

const paths = {

    "/api/gps/location": {

        post: recordLocation
    },

    "/api/gps/me/trip/latest": {

        get: driverLocation
    },

    "/api/gps/me/deliveries/{deliveryId}/latest": {

        get: op(

            CUSTOMER,

            "getCustomerDeliveryLocation",

            "Get customer's live shipment location",

            {
                deliveryId: id,

                trackingNumber: string,

                deliveryStatus: string,

                trackingAvailable: bool,

                hasLocation: bool,

                latestLocation: {
                    ...schemas.PrivateGPSLocation,
                    nullable: true
                },

                tracking
            },

            {
                parameters: [deliveryId],

                description:
                    "Customer ownership is required. Tracking is available " +
                    "only after pickup while the delivery is in_transit or arrived. " +
                    "Other customers' deliveries return 404."
            }
        )
    },

    "/api/gps/vehicles/{vehicleId}/latest": {

        get: op(

            OPERATIONS,

            "getLatestVehicleLocation",

            "Get latest company vehicle location",

            {
                vehicle:
                    object(vehicleFields),

                hasLocation: bool,

                latestLocation: {
                    ...schemas.GPSLocationDetails,
                    nullable: true
                },

                trip: {
                    ...object(tripFields),
                    nullable: true
                },

                activeTripId: nullableId,

                belongsToActiveTrip: bool,

                tracking
            },

            {
                parameters: [vehicleId],

                description:
                    "Returns historical last-known location when applicable. " +
                    "Use tracking status and belongsToActiveTrip before " +
                    "displaying a position as live."
            }
        )
    },

    "/api/gps/vehicles/{vehicleId}/history": {

        get: op(

            OPERATIONS,

            "getVehicleLocationHistory",

            "Get vehicle GPS history",

            {
                vehicle: object(vehicleFields),

                trip: {
                    ...object(tripFields),
                    nullable: true
                },

                hasLocationHistory: bool,

                filters: object({
                    tripId: nullableId,
                    from: nullableDateTime,
                    to: nullableDateTime,
                    sort: enumOf([
                        "oldest",
                        "newest"
                    ])
                }),

                locations: arrayOf(
                    schemaRef("GPSLocationDetails")
                ),

                pagination:
                    pagination("totalRecords")
            },

            {
                parameters: [
                    vehicleId,
                    ...historyParameters
                ],

                description:
                    "Paginated vehicle location history scoped to the authenticated company."
            }
        )
    }
}

module.exports = {
    schemas,
    paths
}