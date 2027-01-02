const {
    OPERATIONS,
    id,
    string,
    bool,
    integer,
    number,
    dateTime,
    nullableDateTime,
    nullableId,
    timestamps,
    enumOf,
    arrayOf,
    object,
    schemaRef,
    pathId,
    queryParameter,
    pagination,
    operation
} = require("../fleetHelpers")

const {
    jsonResponse
} = require("../openapiHelpers")

const signedNumber = {
    type: "number"
}

const nullableNumber = {
    ...number,
    nullable: true
}

const nullableString = {
    ...string,
    nullable: true
}

const positiveInteger = {
    type: "integer",
    minimum: 1
}

const coordinate = schemaRef("Coordinate")

const point = schemaRef("GeoPoint")

const waypointType = enumOf([
    "start",
    "pickup",
    "delivery",
    "end"
])

const tripStatuses = [
    "assigned",
    "in_progress",
    "completed",
    "cancelled",
    "failed"
]

const serviceSeconds = {

    type: "integer",

    minimum: 0,

    maximum: 86400,

    default: 300
}

const tripIdentity = {

    tripId: id,

    tripNumber: string,

    tripStatus: enumOf(tripStatuses),

    routeVersion: positiveInteger
}

const routeFields = {

    _id: id,

    companyId: id,

    tripId: id,

    driverId: id,

    vehicleId: id,

    version: positiveInteger,

    isCurrent: bool,

    generationType: enumOf([
        "initial",
        "manual_recalculation",
        "automatic_recalculation"
    ]),

    previousRouteId: nullableId,

    provider: enumOf(["osrm"]),

    profile: enumOf(["driving"]),

    distanceMeters: number,

    durationSeconds: number,

    optimization:
        schemaRef("RouteOptimization"),

    calculatedAt: dateTime,

    createdBy: nullableId,

    ...timestamps
}

const freshness = object({

    isFresh: bool,

    ageSeconds: nullableNumber,

    reason: nullableString
})

const latestGPS = {

    ...object({

        gpsLocationId: id,

        latitude: {
            type: "number",
            minimum: -90,
            maximum: 90
        },

        longitude: {
            type: "number",
            minimum: -180,
            maximum: 180
        },

        accuracyMeters: nullableNumber,

        recordedAt: dateTime
    }),

    nullable: true
}

const transitionFields = {

    eventType: string,

    previousState: string,

    currentState: string,

    distanceMeters: nullableNumber,

    recordedAt: dateTime,

    gpsLocationId: nullableId
}

const transition = {

    ...object(transitionFields),

    nullable: true
}

const etaFields = {

    ...tripIdentity,

    routeId: id,

    etaAvailable: bool,

    etaMode: enumOf([
        "planned",
        "live",
        "live_delayed",
        "unavailable"
    ]),

    reason: nullableString,

    origin: coordinate,

    tracking: {
        ...object({

            trackingStatus: string,

            trackingActive: bool,

            isStale: bool,

            ageSeconds: nullableNumber,

            lastRecordedAt: nullableDateTime,

            evaluatedAt: dateTime,

            liveThresholdSeconds: integer,

            staleThresholdSeconds: integer
        }),

        nullable: true
    },

    gpsRecordedAt: nullableDateTime,

    estimationBaseTime: dateTime,

    remainingDistanceMeters: number,

    remainingDistanceKm: number,

    remainingDrivingSeconds: number,

    remainingDrivingMinutes: number,

    remainingServiceSeconds: number,

    remainingServiceMinutes: number,

    totalRemainingSeconds: number,

    totalRemainingMinutes: number,

    remainingStopCount: integer,

    remainingDeliveryCount: integer,

    delayedDeliveryCount: integer,

    nextStop: null,

    estimatedTripFinishAt: nullableDateTime,

    expectedTripFinishAt: dateTime,

    tripDelaySeconds: {
        ...signedNumber,
        nullable: true
    },

    isTripDelayed: {
        ...bool,
        nullable: true
    },

    stopEstimates: arrayOf(
        schemaRef("ETAStop")
    ),

    calculatedAt: dateTime
}

const schemas = {

    GenerateRouteRequest: object({

        startLocation: coordinate,

        endLocation: {

            ...object({
                latitude: {
                    type: "number",
                    minimum: -90,
                    maximum: 90
                },

                longitude: {
                    type: "number",
                    minimum: -180,
                    maximum: 180
                }

            }, ["latitude", "longitude"], true),

            nullable: true
        },

        objective: {
            ...enumOf([
                "distance",
                "duration"
            ]),
            default: "duration"
        },

        pickupServiceSeconds:
            serviceSeconds,

        deliveryServiceSeconds:
            serviceSeconds

    }, ["startLocation"], true),

    RouteOptimization: object({

        isOptimized: bool,

        algorithm: enumOf([
            "none",
            "nearest_neighbor",
            "nearest_neighbor_2opt"
        ]),

        originalDistanceMeters:
            nullableNumber,

        originalDurationSeconds:
            nullableNumber
    }),

    RouteWaypoint: object({

        sequence: integer,

        waypointType,

        deliveryId: nullableId,

        requestedLocation: point,

        snappedLocation: point,

        snapDistanceMeters: number,

        estimatedServiceSeconds: number,

        name: string
    }),

    RouteLeg: object({

        legNumber: positiveInteger,

        fromWaypointIndex: integer,

        toWaypointIndex: positiveInteger,

        distanceMeters: number,

        durationSeconds: number
    }),

    RouteGeometry: object({

        type: enumOf(["LineString"]),

        coordinates: arrayOf(

            arrayOf(
                { type: "number" },
                {
                    minItems: 2,
                    maxItems: 2
                }
            ),

            {
                minItems: 2,
                maxItems: 100000,
                description:
                    "GeoJSON [longitude, latitude] coordinate pairs"
            }
        )
    }),

    TripRouteSummary: object(routeFields),

    TripRoute: object({

        ...routeFields,

        waypoints: arrayOf(
            schemaRef("RouteWaypoint")
        ),

        legs: arrayOf(
            schemaRef("RouteLeg")
        ),

        geometry:
            schemaRef("RouteGeometry")
    }),

    RouteSavings: object({

        savedDistanceMeters: signedNumber,

        savedDistanceKm: signedNumber,

        savedDurationSeconds: signedNumber,

        savedDurationMinutes: signedNumber,

        distanceSavingsPercentage: signedNumber,

        durationSavingsPercentage: signedNumber
    }),

    RouteMetrics: object({

        straightLineDistanceMeters: number,

        straightLineDistanceKm: number,

        roadDistanceMeters: number,

        roadDistanceKm: number,

        roadDistanceRatio: nullableNumber,

        drivingDurationSeconds: number,

        drivingDurationMinutes: number,

        serviceDurationSeconds: number,

        serviceDurationMinutes: number,

        totalEstimatedSeconds: number,

        totalEstimatedMinutes: number,

        averageDrivingSpeedKmph: nullableNumber
    }),

    RouteStopEstimate: object({

        waypointIndex: integer,

        estimatedArrivalOffsetSeconds: number,

        estimatedDepartureOffsetSeconds: number,

        serviceDurationSeconds: number
    }),

    ETAStop: object({

        sequence: integer,

        waypointType,

        deliveryId: nullableId,

        trackingNumber: nullableString,

        deliveryStatus: nullableString,

        location: coordinate,

        estimatedArrivalAt: dateTime,

        estimatedDepartureAt: dateTime,

        expectedArrivalAt: nullableDateTime,

        expectedCompletionAt: nullableDateTime,

        estimatedServiceSeconds: number,

        delaySeconds: {
            ...signedNumber,
            nullable: true
        },

        delayMinutes: {
            ...signedNumber,
            nullable: true
        },

        isDelayed: {
            ...bool,
            nullable: true
        }
    }),

    Geofence: object({

        geofenceId: string,

        sequence: integer,

        deliveryId: id,

        trackingNumber: string,

        deliveryStatus: string,

        geofenceType: enumOf([
            "pickup",
            "delivery"
        ]),

        center: coordinate,

        radiusMeters: number,

        exitRadiusMeters: number,

        activeFrom: dateTime,

        detectionAvailable: bool,

        currentPosition: enumOf([
            "inside",
            "outside",
            "uncertain",
            "unknown"
        ]),

        lastKnownState: string,

        distanceMeters: nullableNumber,

        gpsFreshness: freshness,

        reason: nullableString,

        transitionDetected: bool,

        transition,

        lastObservedTransition: transition
    }),

    GeofenceTransition: object({

        geofenceId: string,

        deliveryId: id,

        geofenceType: string,

        ...transitionFields
    }),

    RouteDeviationResult: object({

        ...tripIdentity,

        routeId: id,

        driverId: id,

        vehicleId: id,

        latestGPS,

        thresholds: object({

            onRouteMeters: number,

            offRouteMeters: number,

            maxAccuracyMeters: number,

            confirmationReadings: positiveInteger,

            maxGPSAgeSeconds: number,

            maxObservationGapSeconds: number
        }),

        detectionAvailable: bool,

        currentPosition: enumOf([
            "on_route",
            "off_route",
            "uncertain",
            "unknown"
        ]),

        confirmedState: string,

        lastKnownState: string,

        isDeviating: {
            type: "boolean",
            nullable: true
        },

        distanceFromRouteMeters:
            nullableNumber,

        nearestSegmentIndex: {
            ...integer,
            nullable: true
        },

        nearestRoutePoint: {

            ...object({

                latitude: {
                    type: "number"
                },

                longitude: {
                    type: "number"
                }
            }),

            nullable: true
        },

        candidateState: nullableString,

        consecutiveReadings: integer,

        requiredConfirmationReadings:
            positiveInteger,

        gpsFreshness: freshness,

        reason: nullableString,

        transitionDetected: bool,

        transition,

        lastObservedTransition: transition,

        evaluatedAt: dateTime
    })
}

etaFields.nextStop = {

    ...schemas.ETAStop,

    nullable: true
}

schemas.TripETAResult = object(

    etaFields,

    [
        "tripId",
        "tripNumber",
        "tripStatus",
        "routeVersion",
        "etaAvailable",
        "etaMode",
        "nextStop",
        "estimatedTripFinishAt",
        "stopEstimates",
        "calculatedAt"
    ]
)

const tripId = pathId(
    "tripId",
    "Trip ID"
)

const op = (
    operationId,
    summary,
    properties,
    options = {}
) => operation(

    "Routing",

    OPERATIONS,

    operationId,

    summary,

    properties,

    {
        message: true,

        parameters: [tripId],

        conflict: true,

        ...options
    }
)

const addRoutingProviderErrors = endpoint => {

    endpoint.responses[502] = jsonResponse(
        "Routing provider returned an invalid response",
        "ErrorResponse"
    )

    endpoint.responses[504] = jsonResponse(
        "Routing provider request timed out",
        "ErrorResponse"
    )

    return endpoint
}

const generateRoute = addRoutingProviderErrors(

    op(

        "generateTripRoute",

        "Generate and store optimized trip route",

        {
            route: schemaRef("TripRoute"),

            objective: enumOf([
                "distance",
                "duration"
            ]),

            savings:
                schemaRef("RouteSavings"),

            metrics:
                schemaRef("RouteMetrics"),

            stopEstimates: arrayOf(
                schemaRef("RouteStopEstimate")
            )
        },

        {
            status: 201,

            body: "GenerateRouteRequest",

            description:
                "Requires an assigned trip that has not started. " +
                "Optimizes stops using OSRM while preserving pickup-before-delivery order. " +
                "Regeneration creates a new route version."
        }
    )
)

const getETA = addRoutingProviderErrors(

    op(

        "getTripETA",

        "Calculate planned or dynamic ETA",

        etaFields,

        {
            description:
                "Uses the planned origin for assigned trips and GPS for active trips. " +
                "Returns etaAvailable false when GPS is missing or stale."
        }
    )
)

// ETA has conditional response fields.

getETA.responses[200]
    .content["application/json"]
    .schema.required = [

        "success",

        "message",

        ...schemas.TripETAResult.required
    ]

const paths = {

    "/api/routes/trips/{tripId}/generate": {

        post: generateRoute
    },

    "/api/routes/trips/{tripId}/current": {

        get: op(

            "getCurrentTripRoute",

            "Retrieve current route version",

            {
                hasRoute: bool,

                route: {

                    ...schemas.TripRoute,

                    nullable: true
                }
            },

            {
                description:
                    "Returns hasRoute false and route null if no route exists."
            }
        )
    },

    "/api/routes/trips/{tripId}/history": {

        get: op(

            "getTripRouteHistory",

            "Retrieve route version history",

            {
                routes: arrayOf(
                    schemaRef("TripRouteSummary")
                ),

                pagination:
                    pagination("totalRecords")
            },

            {
                parameters: [

                    tripId,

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
                        "Versions per page",
                        {
                            type: "integer",
                            minimum: 1,
                            maximum: 50,
                            default: 10
                        }
                    )
                ],

                description:
                    "Newest versions first. Geometry, waypoints and legs " +
                    "are omitted from history summaries."
            }
        )
    },

    "/api/routes/trips/{tripId}/eta": {

        get: getETA
    },

    "/api/routes/trips/{tripId}/geofences": {

        get: op(

            "getTripGeofences",

            "Evaluate pickup and delivery geofences",

            {
                ...tripIdentity,

                vehicleId: id,

                driverId: id,

                latestGPS,

                summary: object({

                    totalGeofences: integer,

                    insideCount: integer,

                    outsideCount: integer,

                    uncertainCount: integer,

                    unknownCount: integer,

                    transitionCount: integer
                }),

                geofences: arrayOf(
                    schemaRef("Geofence")
                ),

                transitions: arrayOf(
                    schemaRef("GeofenceTransition")
                ),

                evaluatedAt: dateTime
            },

            {
                description:
                    "Requires an in-progress trip and current route. " +
                    "Evaluates GPS freshness, accuracy and entry/exit transitions. " +
                    "Does not automatically complete a delivery."
            }
        )
    },

    "/api/routes/trips/{tripId}/deviation": {

        get: op(

            "getRouteDeviation",

            "Evaluate vehicle route deviation",

            schemas.RouteDeviationResult.properties,

            {
                description:
                    "Requires an in-progress trip and current route. " +
                    "Uses configurable on-route and off-route thresholds, " +
                    "GPS accuracy and consecutive confirmations."
            }
        )
    }
}

module.exports = {
    schemas,
    paths
}