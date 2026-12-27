const mongoose = require("mongoose")

const Trip = require("../models/tripModel")
const Delivery = require("../models/deliveryModel")
const TripRoute = require("../models/tripRouteModel")
const GPSLocation = require("../models/gpsLocationModel")

const createError = require("../utils/createError")

const {
    getCoordinateFromPoint,
    addSeconds,
    calculateDelaySeconds,
    getRemainingWaypoints,
    formatStopEstimates
} = require("../utils/etaUtils")

const {
    calculateRouteMetricsService
} = require("./routeCalculationServices")

const {
    getTrackingReliability
} = require("../utils/trackingReliabilityUtils")

// ==================== VALIDATE TRIP ID ====================

const validateTripId = tripId => {

    if (!mongoose.isObjectIdOrHexString(tripId)) {

        throw createError(
            "Invalid trip ID",
            400
        )
    }
}

// ==================== GET TRIP ====================

const getTrip = async (companyId, tripId) => {

    validateTripId(tripId)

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
        !["assigned", "in_progress"].includes(
            trip.status
        ) ||
        trip.isActive !== true
    ) {

        throw createError(
            "ETA is unavailable for inactive trips",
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
            "Generate a trip route before calculating ETA",
            409
        )
    }

    return route
}

// ==================== GET TRIP DELIVERIES ====================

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
            "Trip delivery information is inconsistent",
            409
        )
    }

    const allowedStatuses = trip.status === "assigned"
        ? ["assigned"]
        : [
            "assigned",
            "in_transit",
            "arrived",
            "delivered"
        ]

    if (
        deliveries.some(
            delivery =>
                !allowedStatuses.includes(
                    delivery.status
                )
        )
    ) {

        throw createError(
            "Delivery status is inconsistent with trip status",
            409
        )
    }

    return deliveries
}

// ==================== VALIDATE ROUTE DELIVERIES ====================

const validateRouteDeliveries = (
    trip,
    route,
    deliveries
) => {

    const tripDeliveryIds = new Set(
        trip.deliveryIds.map(
            id => String(id)
        )
    )

    const routeDeliveries = new Map()

    const deliveryMap = new Map(
        deliveries.map(delivery => [
            String(delivery._id),
            delivery
        ])
    )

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

        if (!tripDeliveryIds.has(deliveryId)) {

            throw createError(
                "Stored route does not match trip deliveries",
                409
            )
        }

        const delivery = deliveryMap.get(
            deliveryId
        )

        const address =
            waypoint.waypointType === "pickup"
                ? delivery.pickupAddress
                : delivery.deliveryAddress

        const actualLocation =
            getCoordinateFromPoint(
                address?.location
            )

        const storedLocation =
            getCoordinateFromPoint(
                waypoint.requestedLocation
            )

        if (
            actualLocation.latitude !==
                storedLocation.latitude ||
            actualLocation.longitude !==
                storedLocation.longitude
        ) {

            throw createError(
                "Delivery coordinates changed. Route recalculation required",
                409
            )
        }

        if (!routeDeliveries.has(deliveryId)) {

            routeDeliveries.set(
                deliveryId,
                {
                    pickup: 0,
                    delivery: 0
                }
            )
        }

        const counts = routeDeliveries.get(
            deliveryId
        )

        if (
            waypoint.waypointType === "delivery" &&
            counts.pickup !== 1
        ) {

            throw createError(
                "Invalid pickup and delivery sequence",
                409
            )
        }

        counts[waypoint.waypointType]++
    }

    for (const deliveryId of tripDeliveryIds) {

        const counts = routeDeliveries.get(
            deliveryId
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
}

// ==================== GET LATEST GPS ====================

const getLatestGPS = async (
    companyId,
    trip
) => {

    if (!trip.startedAt) {

        throw createError(
            "Trip start time is missing",
            409
        )
    }

    return GPSLocation.findOne({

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
        .lean()
}

// ==================== CREATE STATE SNAPSHOT ====================

const createStateSnapshot = (
    trip,
    route,
    deliveries
) => {

    return JSON.stringify({

        tripId: String(trip._id),

        tripVersion: trip.__v,

        status: trip.status,

        driverId: String(trip.driverId),

        vehicleId: String(trip.vehicleId),

        scheduledStartAt:
            trip.scheduledStartAt,

        expectedEndAt:
            trip.expectedEndAt,

        routeId: String(route._id),

        routeVersion: route.version,

        deliveries: deliveries.map(
            delivery => ({

                id: String(delivery._id),

                version: delivery.__v,

                status: delivery.status,

                scheduledPickupAt:
                    delivery.scheduledPickupAt,

                expectedDeliveryAt:
                    delivery.expectedDeliveryAt,

                pickupLocation:
                    delivery.pickupAddress?.location,

                deliveryLocation:
                    delivery.deliveryAddress?.location
            })
        ).sort(
            (a, b) => a.id.localeCompare(b.id)
        )
    })
}

// ==================== CALCULATE TRIP ETA ====================

const calculateTripETAService = async (
    companyId,
    tripId
) => {

    const trip = await getTrip(
        companyId,
        tripId
    )

    const route = await getCurrentRoute(
        companyId,
        trip
    )

    const deliveries = await getTripDeliveries(
        companyId,
        trip
    )

    validateRouteDeliveries(
        trip,
        route,
        deliveries
    )

    const originalSnapshot = createStateSnapshot(
        trip,
        route,
        deliveries
    )

    const calculationStartedAt = new Date()

    const isPlanned =
        trip.status === "assigned"

    let origin

    let baseTime

    let latestGPS = null

    let tracking = null

    let etaMode

    // ==================== PLANNED ETA ====================

    if (isPlanned) {

        origin = getCoordinateFromPoint(
            route.waypoints[0].requestedLocation
        )

        const scheduledStart = new Date(
            trip.scheduledStartAt
        ).getTime()

        if (!Number.isFinite(scheduledStart)) {

            throw createError(
                "Invalid scheduled trip start time",
                409
            )
        }

        baseTime = new Date(

            Math.max(

                calculationStartedAt.getTime(),

                scheduledStart
            )
        )

        etaMode = "planned"
    }

    // ==================== LIVE ETA ====================

    else {

        latestGPS = await getLatestGPS(
            companyId,
            trip
        )

        tracking = getTrackingReliability(
            latestGPS,
            true,
            calculationStartedAt
        )

        if (
            !latestGPS ||
            tracking.trackingStatus === "no_data" ||
            tracking.trackingStatus === "stale"
        ) {

            return {

                tripId: trip._id,

                tripNumber: trip.tripNumber,

                tripStatus: trip.status,

                routeVersion: route.version,

                etaAvailable: false,

                etaMode: "unavailable",

                reason: !latestGPS
                    ? "GPS_LOCATION_NOT_AVAILABLE"
                    : "GPS_LOCATION_STALE",

                tracking,

                nextStop: null,

                estimatedTripFinishAt: null,

                stopEstimates: [],

                calculatedAt: new Date()
            }
        }

        origin = getCoordinateFromPoint(
            latestGPS.location
        )

        baseTime = calculationStartedAt

        etaMode =
            tracking.trackingStatus === "delayed"
                ? "live_delayed"
                : "live"
    }

    // ==================== REMAINING STOPS ====================

    const remainingWaypoints =
        getRemainingWaypoints(
            route,
            deliveries
        )

    const coordinates = [

        origin,

        ...remainingWaypoints.map(
            waypoint =>
                getCoordinateFromPoint(
                    waypoint.requestedLocation
                )
        )
    ]

    const serviceDurations = [

        0,

        ...remainingWaypoints.map(
            waypoint =>
                waypoint.estimatedServiceSeconds
        )
    ]

    let remainingDistanceMeters = 0

    let remainingDrivingSeconds = 0

    let remainingServiceSeconds = 0

    let totalRemainingSeconds = 0

    let stopEstimates = []

    // ==================== OSRM CALCULATION ====================

    if (remainingWaypoints.length > 0) {

        const result =
            await calculateRouteMetricsService(
                coordinates,
                serviceDurations
            )

        remainingDistanceMeters =
            result.distanceMeters

        remainingDrivingSeconds =
            result.metrics.drivingDurationSeconds

        remainingServiceSeconds =
            result.metrics.serviceDurationSeconds

        totalRemainingSeconds =
            result.metrics.totalEstimatedSeconds

        stopEstimates = formatStopEstimates(

            remainingWaypoints,

            result.stopEstimates,

            deliveries,

            baseTime
        )
    }

    // ==================== REVALIDATE STATE ====================

    const currentTrip = await getTrip(
        companyId,
        tripId
    )

    const currentRoute = await getCurrentRoute(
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

    if (currentSnapshot !== originalSnapshot) {

        throw createError(
            "Trip or route changed during ETA calculation. Retry request.",
            409
        )
    }

    const calculatedAt = new Date()

    // ==================== RECHECK GPS FRESHNESS ====================

    if (!isPlanned) {

        tracking = getTrackingReliability(
            latestGPS,
            true,
            calculatedAt
        )

        if (tracking.trackingStatus === "stale") {

            return {

                tripId: trip._id,

                tripNumber: trip.tripNumber,

                tripStatus: trip.status,

                routeVersion: route.version,

                etaAvailable: false,

                etaMode: "unavailable",

                reason: "GPS_LOCATION_STALE",

                tracking,

                nextStop: null,

                estimatedTripFinishAt: null,

                stopEstimates: [],

                calculatedAt
            }
        }

        etaMode =
            tracking.trackingStatus === "delayed"
                ? "live_delayed"
                : "live"
    }

    // ==================== TRIP FINISH ETA ====================

    const lastStop =
        stopEstimates[stopEstimates.length - 1]

    const estimatedTripFinishAt = lastStop
        ? lastStop.estimatedDepartureAt
        : addSeconds(
            baseTime,
            totalRemainingSeconds
        )

    const tripDelaySeconds =
        calculateDelaySeconds(

            estimatedTripFinishAt,

            trip.expectedEndAt
        )

    const deliveryEstimates =
        stopEstimates.filter(
            stop => stop.waypointType === "delivery"
        )

    const delayedDeliveries =
        deliveryEstimates.filter(
            stop => stop.isDelayed === true
        )

    // ==================== RESPONSE ====================

    return {

        tripId: trip._id,

        tripNumber: trip.tripNumber,

        tripStatus: trip.status,

        routeId: route._id,

        routeVersion: route.version,

        etaAvailable: true,

        etaMode,

        origin,

        tracking,

        gpsRecordedAt:
            latestGPS?.recordedAt || null,

        estimationBaseTime: baseTime,

        remainingDistanceMeters,

        remainingDistanceKm:
            Math.round(
                remainingDistanceMeters / 1000 * 100
            ) / 100,

        remainingDrivingSeconds,

        remainingDrivingMinutes:
            Math.round(
                remainingDrivingSeconds / 60 * 100
            ) / 100,

        remainingServiceSeconds,

        remainingServiceMinutes:
            Math.round(
                remainingServiceSeconds / 60 * 100
            ) / 100,

        totalRemainingSeconds,

        totalRemainingMinutes:
            Math.round(
                totalRemainingSeconds / 60 * 100
            ) / 100,

        remainingStopCount:
            remainingWaypoints.length,

        remainingDeliveryCount:
            deliveryEstimates.length,

        delayedDeliveryCount:
            delayedDeliveries.length,

        nextStop:
            stopEstimates[0] || null,

        estimatedTripFinishAt,

        expectedTripFinishAt:
            trip.expectedEndAt,

        tripDelaySeconds,

        isTripDelayed:
            tripDelaySeconds === null
                ? null
                : tripDelaySeconds > 0,

        stopEstimates,

        calculatedAt
    }
}

module.exports = {

    calculateTripETAService
}