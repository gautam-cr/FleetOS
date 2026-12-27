const mongoose = require("mongoose")

const Trip = require(
    "../models/tripModel"
)

const Delivery = require(
    "../models/deliveryModel"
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

const geofenceConfig = require(
    "../config/geofence"
)

const {

    getCoordinateFromPoint

} = require("../utils/etaUtils")

const {

    detectGeofenceTransition

} = require("../utils/geofenceUtils")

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
            "Geofence detection requires an active trip",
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

// ==================== GET DELIVERIES ====================

const getTripDeliveries = async (
    companyId,
    trip
) => {

    const deliveries = await Delivery.find({

        _id: {
            $in: trip.deliveryIds
        },

        companyId,

        assignedDriver: trip.driverId,

        assignedVehicle: trip.vehicleId

    }).lean()

    if (
        deliveries.length !==
        trip.deliveryIds.length
    ) {

        throw createError(
            "Trip delivery assignments are inconsistent",
            409
        )
    }

    if (
        deliveries.some(
            delivery =>
                ![
                    "assigned",
                    "in_transit",
                    "arrived",
                    "delivered"
                ].includes(delivery.status)
        )
    ) {

        throw createError(
            "Trip delivery status is inconsistent",
            409
        )
    }

    return deliveries
}

// ==================== GET GPS HISTORY ====================

const getGPSHistory = async (
    companyId,
    trip
) => {

    return GPSLocation.find({

        companyId,

        tripId: trip._id,

        driverId: trip.driverId,

        vehicleId: trip.vehicleId,

        recordedAt: {

            $gte: trip.startedAt
        }

    })

        .sort({

            recordedAt: -1,

            _id: -1
        })

        .limit(
            geofenceConfig.historyLimit
        )

        .lean()
}

// ==================== BUILD GEOFENCES ====================

const buildGeofences = (
    trip,
    route,
    deliveries
) => {

    const deliveryMap = new Map(

        deliveries.map(delivery => [

            String(delivery._id),

            delivery
        ])
    )

    const routeCounts = new Map()

    const geofences = []

    for (const waypoint of route.waypoints) {

        if (
            !["pickup", "delivery"].includes(
                waypoint.waypointType
            )
        ) {
            continue
        }

        const deliveryId = String(
            waypoint.deliveryId
        )

        const delivery = deliveryMap.get(
            deliveryId
        )

        if (!delivery) {

            throw createError(
                "Route delivery does not belong to trip",
                409
            )
        }

        if (!routeCounts.has(deliveryId)) {

            routeCounts.set(
                deliveryId,
                {
                    pickup: 0,
                    delivery: 0
                }
            )
        }

        const counts =
            routeCounts.get(deliveryId)

        if (
            waypoint.waypointType ===
                "delivery" &&
            counts.pickup !== 1
        ) {

            throw createError(
                "Invalid route waypoint order",
                409
            )
        }

        counts[waypoint.waypointType]++

        const isPickup =
            waypoint.waypointType ===
            "pickup"

        const address = isPickup
            ? delivery.pickupAddress
            : delivery.deliveryAddress

        const center =
            getCoordinateFromPoint(
                address?.location
            )

        const routeCenter =
            getCoordinateFromPoint(
                waypoint.requestedLocation
            )

        if (
            center.latitude !==
                routeCenter.latitude ||
            center.longitude !==
                routeCenter.longitude
        ) {

            throw createError(
                "Delivery coordinates changed. Route recalculation required",
                409
            )
        }

        const isEligible = isPickup

            ? delivery.status === "assigned"

            : [
                "in_transit",
                "arrived"
            ].includes(delivery.status)

        if (!isEligible) {
            continue
        }

        const activeFrom = isPickup

            ? trip.startedAt

            : delivery.pickedUpAt

        if (!activeFrom) {

            throw createError(
                "Geofence activation time is missing",
                409
            )
        }

        const radiusMeters = isPickup

            ? geofenceConfig
                .pickupRadiusMeters

            : geofenceConfig
                .deliveryRadiusMeters

        geofences.push({

            geofenceId:
                `${deliveryId}:${waypoint.waypointType}`,

            sequence: waypoint.sequence,

            deliveryId: delivery._id,

            trackingNumber:
                delivery.trackingNumber,

            deliveryStatus:
                delivery.status,

            geofenceType:
                waypoint.waypointType,

            center,

            radiusMeters,

            exitRadiusMeters:
                radiusMeters +
                geofenceConfig.exitBufferMeters,

            activeFrom
        })
    }

    for (const delivery of deliveries) {

        const counts = routeCounts.get(
            String(delivery._id)
        )

        if (
            !counts ||
            counts.pickup !== 1 ||
            counts.delivery !== 1
        ) {

            throw createError(
                "Stored route is missing delivery waypoints",
                409
            )
        }
    }

    return geofences
}

// ==================== STATE SNAPSHOT ====================

const createStateSnapshot = (
    trip,
    route,
    deliveries
) => {

    return JSON.stringify({

        tripId: String(trip._id),

        status: trip.status,

        startedAt: trip.startedAt,

        driverId: String(trip.driverId),

        vehicleId: String(trip.vehicleId),

        deliveryIds: trip.deliveryIds.map(
            id => String(id)
        ),

        routeId: String(route._id),

        routeVersion: route.version,

        deliveries: deliveries.map(

            delivery => ({

                id: String(delivery._id),

                status: delivery.status,

                pickedUpAt:
                    delivery.pickedUpAt || null,

                pickupLocation:
                    delivery.pickupAddress?.location,

                deliveryLocation:
                    delivery.deliveryAddress?.location
            })

        ).sort(
            (a, b) =>
                a.id.localeCompare(b.id)
        )
    })
}

// ==================== GET TRIP GEOFENCES ====================

const getTripGeofencesService = async (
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

    const deliveries =
        await getTripDeliveries(
            companyId,
            trip
        )

    const originalSnapshot =
        createStateSnapshot(
            trip,
            route,
            deliveries
        )

    const geofences = buildGeofences(
        trip,
        route,
        deliveries
    )

    const gpsHistory = await getGPSHistory(
        companyId,
        trip
    )

    const latestGPS =
        gpsHistory[0] || null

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

    const currentDeliveries =
        await getTripDeliveries(
            companyId,
            currentTrip
        )

    const currentSnapshot =
        createStateSnapshot(

            currentTrip,

            currentRoute,

            currentDeliveries
        )

    if (
        originalSnapshot !==
        currentSnapshot
    ) {

        throw createError(
            "Trip changed during geofence detection. Retry request.",
            409
        )
    }

    const evaluatedAt = new Date()

    const results = geofences.map(
        geofence => {

            // Only evaluate GPS observations
            // recorded after this fence became
            // relevant to the delivery lifecycle.

            const relevantHistory =
                gpsHistory.filter(

                    gps =>

                        new Date(
                            gps.recordedAt
                        ).getTime() >=

                        new Date(
                            geofence.activeFrom
                        ).getTime()
                )

            const detection =
                detectGeofenceTransition(

                    geofence.center,

                    geofence.radiusMeters,

                    relevantHistory,

                    evaluatedAt
                )

            return {

                ...geofence,

                ...detection
            }
        }
    )

    const insideGeofences =
        results.filter(

            geofence =>

                geofence.currentPosition ===
                "inside"
        )

    const outsideGeofences =
        results.filter(

            geofence =>

                geofence.currentPosition ===
                "outside"
        )

    const uncertainGeofences =
        results.filter(

            geofence =>

                geofence.currentPosition ===
                "uncertain"
        )

    const unknownGeofences =
        results.filter(

            geofence =>

                geofence.currentPosition ===
                "unknown"
        )

    const transitions = results

        .filter(
            geofence =>
                geofence.transitionDetected
        )

        .map(
            geofence => ({

                geofenceId:
                    geofence.geofenceId,

                deliveryId:
                    geofence.deliveryId,

                geofenceType:
                    geofence.geofenceType,

                ...geofence.transition
            })
        )

    return {

        tripId: trip._id,

        tripNumber: trip.tripNumber,

        tripStatus: trip.status,

        routeVersion: route.version,

        vehicleId: trip.vehicleId,

        driverId: trip.driverId,

        latestGPS: latestGPS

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

        summary: {

            totalGeofences:
                results.length,

            insideCount:
                insideGeofences.length,

            outsideCount:
                outsideGeofences.length,

            uncertainCount:
                uncertainGeofences.length,

            unknownCount:
                unknownGeofences.length,

            transitionCount:
                transitions.length
        },

        geofences: results,

        transitions,

        evaluatedAt
    }
}

module.exports = {

    getTripGeofencesService
}