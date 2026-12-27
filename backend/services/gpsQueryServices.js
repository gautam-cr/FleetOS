
const GPSLocation = require("../models/gpsLocationModel")
const Vehicle = require("../models/vehicleModel")
const Trip = require("../models/tripModel")

const createError = require("../utils/createError")

const {

    validateObjectId,

    buildGPSHistoryQuery,

    buildGPSPagination

} = require("../utils/gpsQueryUtils")


// ==================== VERIFY VEHICLE OWNERSHIP ====================

const getCompanyVehicle = async (
    companyId,
    vehicleId
) => {

    validateObjectId(
        vehicleId,
        "vehicle ID"
    )

    const vehicle = await Vehicle.findOne({

        _id: vehicleId,

        companyId

    }).select(

        "registrationNumber vehicleType manufacturer " +
        "model availabilityStatus isActive odometerKm"

    ).lean()

    if (!vehicle) {

        throw createError(
            "Vehicle not found",
            404
        )
    }

    return vehicle
}


// ==================== FORMAT GPS LOCATION ====================

const formatGPSLocation = gpsLocation => {

    const [longitude, latitude] =
        gpsLocation.location.coordinates

    return {

        ...gpsLocation,

        latitude,

        longitude
    }
}


// ==================== GET LATEST VEHICLE LOCATION ====================

const getLatestVehicleLocationService = async (
    companyId,
    vehicleId
) => {

    const vehicle = await getCompanyVehicle(

        companyId,

        vehicleId
    )

    const gpsLocation = await GPSLocation.findOne({

        companyId,

        vehicleId: vehicle._id

    }).sort({

        recordedAt: -1,

        _id: -1

    }).lean()

    if (!gpsLocation) {

        return {

            vehicle,

            hasLocation: false,

            latestLocation: null,

            trip: null
        }
    }

    const trip = await Trip.findOne({

        _id: gpsLocation.tripId,

        companyId,

        vehicleId: vehicle._id

    }).select(

        "tripNumber driverId status isActive " +
        "startedAt completedAt failedAt"

    ).lean()

    return {

        vehicle,

        hasLocation: true,

        latestLocation: formatGPSLocation(
            gpsLocation
        ),

        trip
    }
}


// ==================== GET VEHICLE LOCATION HISTORY ====================

const getVehicleLocationHistoryService = async (
    companyId,
    vehicleId,
    query
) => {

    const {

        filter,

        page,

        limit,

        skip,

        sort,

        sortValue

    } = buildGPSHistoryQuery(

        companyId,

        vehicleId,

        query
    )


    // Verify vehicle belongs to the company.

    const vehicle = await getCompanyVehicle(

        companyId,

        vehicleId
    )


    // Verify trip ownership if trip filter is provided.

    let trip = null

    if (filter.tripId) {

        trip = await Trip.findOne({

            _id: filter.tripId,

            companyId,

            vehicleId: vehicle._id

        }).select(

            "tripNumber driverId status isActive " +
            "startedAt completedAt failedAt"

        ).lean()

        if (!trip) {

            throw createError(
                "Trip not found for this vehicle",
                404
            )
        }
    }


    // Retrieve GPS history and total matching records.

    const [

        gpsLocations,

        totalRecords

    ] = await Promise.all([

        GPSLocation.find(filter)

            .sort(sort)

            .skip(skip)

            .limit(limit)

            .lean(),

        GPSLocation.countDocuments(filter)
    ])


    // Convert GeoJSON coordinates for frontend usage.

    const locations = gpsLocations.map(
        formatGPSLocation
    )


    return {

        vehicle,

        trip,

        hasLocationHistory: totalRecords > 0,

        filters: {

            tripId: filter.tripId || null,

            from: filter.recordedAt?.$gte || null,

            to: filter.recordedAt?.$lte || null,

            sort: sortValue
        },

        locations,

        pagination: buildGPSPagination(

            page,

            limit,

            totalRecords
        )
    }
}


// ==================== EXPORT ====================

module.exports = {

    getLatestVehicleLocationService,

    getVehicleLocationHistoryService
}
