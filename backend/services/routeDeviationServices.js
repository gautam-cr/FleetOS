const mongoose = require("mongoose")

const Trip = require(
    "../models/tripModel"
)

const TripRoute = require(
    "../models/tripRouteModel"
)

const GPSLocation = require(
    "../models/gpsLocationModel"
)

const createError = require(
    "../utils/createError"
)

const config = require(
    "../config/routeDeviation"
)

const {
    getCoordinateFromPoint
} = require("../utils/etaUtils")

const {
    detectRouteDeviation
} = require(
    "../utils/routeDeviationUtils"
)

// ==================== GET ACTIVE TRIP ====================

const getActiveTrip = async (
    companyId,
    tripId
) => {

    if (
        !mongoose.isObjectIdOrHexString(
            tripId
        )
    ) {

        throw createError(
            "Invalid trip ID",
            400
        )
    }

    const trip = await Trip.findOne({

        _id: tripId,

        companyId

    }).lean()

    if (!trip) {

        throw createError(
            "Trip not found",
            404
        )
    }

    if (
        trip.status !== "in_progress" ||
        trip.isActive !== true ||
        !trip.startedAt
    ) {

        throw createError(
            "Route deviation detection requires an active trip",
            409
        )
    }

    return trip
}

// ==================== GET CURRENT ROUTE ====================

const getCurrentRoute = async (
    companyId,
    trip
) => {

    const route = await TripRoute.findOne({

        companyId,

        tripId: trip._id,

        driverId: trip.driverId,

        vehicleId: trip.vehicleId,

        isCurrent: true

    }).lean()

    if (!route) {

        throw createError(
            "Trip route not available",
            409
        )
    }

    return route
}

// ==================== GET GPS HISTORY ====================

const getGPSHistory = async (
    companyId,
    trip,
    route
) => {

    // Do not compare observations against
    // a route that did not exist at that time.

    const activeFrom = new Date(

        Math.max(

            new Date(
                trip.startedAt
            ).getTime(),

            new Date(
                route.createdAt
            ).getTime()
        )
    )

    if (
        !Number.isFinite(
            activeFrom.getTime()
        )
    ) {

        throw createError(
            "Invalid route activation time",
            409
        )
    }

    return GPSLocation.find({

        companyId,

        tripId: trip._id,

        driverId: trip.driverId,

        vehicleId: trip.vehicleId,

        recordedAt: {

            $gte: activeFrom,

            $lte: new Date(
                Date.now() + 30000
            )
        }

    })

        .sort({

            recordedAt: -1,

            _id: -1
        })

        .limit(
            config.historyLimit
        )

        .lean()
}

// ==================== STATE SNAPSHOT ====================

const createStateSnapshot = (
    trip,
    route
) => JSON.stringify({

    tripId: String(trip._id),

    status: trip.status,

    startedAt: trip.startedAt,

    driverId: String(trip.driverId),

    vehicleId: String(trip.vehicleId),

    routeId: String(route._id),

    routeVersion: route.version
})

// ==================== GET ROUTE DEVIATION ====================

const getRouteDeviationService = async (
    companyId,
    tripId
) => {

    const trip = await getActiveTrip(

        companyId,

        tripId
    )

    const route = await getCurrentRoute(

        companyId,

        trip
    )

    const originalSnapshot =
        createStateSnapshot(

            trip,

            route
        )

    const gpsHistory = await getGPSHistory(

        companyId,

        trip,

        route
    )

    const latestGPS =
        gpsHistory[0] || null

    // ==================== REVALIDATE STATE ====================

    const currentTrip =
        await getActiveTrip(

            companyId,

            tripId
        )

    const currentRoute =
        await getCurrentRoute(

            companyId,

            currentTrip
        )

    const currentSnapshot =
        createStateSnapshot(

            currentTrip,

            currentRoute
        )

    if (
        originalSnapshot !==
        currentSnapshot
    ) {

        throw createError(
            "Trip or route changed during deviation detection. Retry request.",
            409
        )
    }

    const evaluatedAt = new Date()

    const result =
        detectRouteDeviation(

            route.geometry,

            gpsHistory,

            evaluatedAt
        )

    // ==================== RESPONSE ====================

    return {

        tripId: trip._id,

        tripNumber: trip.tripNumber,

        tripStatus: trip.status,

        routeId: route._id,

        routeVersion: route.version,

        driverId: trip.driverId,

        vehicleId: trip.vehicleId,

        latestGPS:

            latestGPS

                ? {

                    gpsLocationId:
                        latestGPS._id,

                    ...getCoordinateFromPoint(
                        latestGPS.location
                    ),

                    accuracyMeters:
                        latestGPS.accuracyMeters,

                    recordedAt:
                        latestGPS.recordedAt
                }

                : null,

        thresholds: {

            onRouteMeters:
                config.onRouteThresholdMeters,

            offRouteMeters:
                config.offRouteThresholdMeters,

            maxAccuracyMeters:
                config.maxAccuracyMeters,

            confirmationReadings:
                config.confirmationReadings,

            maxGPSAgeSeconds:
                config.maxGPSAgeSeconds,

            maxObservationGapSeconds:
                config.maxObservationGapSeconds
        },

        ...result,

        evaluatedAt
    }
}

module.exports = {

    getRouteDeviationService
}