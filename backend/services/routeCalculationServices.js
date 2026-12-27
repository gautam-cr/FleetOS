const createError = require("../utils/createError")

const {
    validateWaypoints
} = require("../utils/routingValidationUtils")

const {
    calculateHaversineDistance,
    roundNumber,
    metersToKilometers,
    secondsToMinutes
} = require("../utils/geoDistanceUtils")

const {
    calculateRouteService,
    calculateDistanceMatrixService
} = require("./osrmServices")

// ==================== VALIDATE SERVICE DURATIONS ====================

const validateServiceDurations = (
    serviceDurations, waypointCount
) => {

    if (serviceDurations === undefined) {

        return Array(waypointCount).fill(0)
    }

    if (
        !Array.isArray(serviceDurations) ||
        serviceDurations.length !== waypointCount
    ) {
        throw createError(
            "Service duration count must match waypoint count",
            400
        )
    }

    const valid = serviceDurations.every(
        duration =>
            typeof duration === "number" &&
            Number.isSafeInteger(duration) &&
            duration >= 0 &&
            duration <= 86400
    )

    if (!valid) {
        throw createError(
            "Invalid waypoint service duration",
            400
        )
    }

    if (serviceDurations[0] !== 0) {
        throw createError(
            "Start waypoint service duration must be zero",
            400
        )
    }

    return [...serviceDurations]
}

// ==================== CALCULATE STRAIGHT-LINE DISTANCE ====================

const calculateTotalStraightLineDistance = (
    waypoints
) => {

    let totalDistance = 0

    for (
        let index = 1;
        index < waypoints.length;
        index++
    ) {

        totalDistance +=
            calculateHaversineDistance(
                waypoints[index - 1],
                waypoints[index]
            )
    }

    return totalDistance
}

// ==================== CALCULATE ROUTE METRICS ====================

const calculateRouteMetricsService = async (
    waypoints,
    serviceDurations
) => {

    const validatedWaypoints =
        validateWaypoints(waypoints)

    const validatedDurations =
        validateServiceDurations(
            serviceDurations,
            validatedWaypoints.length
        )

    const route = await calculateRouteService(
        validatedWaypoints
    )

    const straightLineDistanceMeters =
        calculateTotalStraightLineDistance(
            validatedWaypoints
        )

    const totalServiceSeconds =
        validatedDurations.reduce(
            (total, duration) =>
                total + duration,
            0
        )

    const totalEstimatedSeconds =
        route.durationSeconds +
        totalServiceSeconds

    const averageDrivingSpeedKmph =
        route.durationSeconds > 0
            ? roundNumber(
                route.distanceMeters /
                route.durationSeconds * 3.6
            )
            : null

    const roadDistanceRatio =
        straightLineDistanceMeters > 0
            ? roundNumber(
                route.distanceMeters /
                straightLineDistanceMeters
            )
            : null

    let elapsedSeconds = 0

    const stopEstimates = [

        {
            waypointIndex: 0,
            estimatedArrivalOffsetSeconds: 0,
            estimatedDepartureOffsetSeconds: 0,
            serviceDurationSeconds: 0
        }
    ]

    for (
        let index = 1;
        index < validatedWaypoints.length;
        index++
    ) {

        const leg = route.legs[index - 1]

        elapsedSeconds += leg.durationSeconds

        const arrivalOffset = elapsedSeconds

        elapsedSeconds +=
            validatedDurations[index]

        stopEstimates.push({

            waypointIndex: index,

            estimatedArrivalOffsetSeconds:
                roundNumber(arrivalOffset),

            estimatedDepartureOffsetSeconds:
                roundNumber(elapsedSeconds),

            serviceDurationSeconds:
                validatedDurations[index]
        })
    }

    return {

        ...route,

        metrics: {

            straightLineDistanceMeters:
                roundNumber(
                    straightLineDistanceMeters
                ),

            straightLineDistanceKm:
                metersToKilometers(
                    straightLineDistanceMeters
                ),

            roadDistanceMeters:
                route.distanceMeters,

            roadDistanceKm:
                route.distanceKm,

            roadDistanceRatio,

            drivingDurationSeconds:
                route.durationSeconds,

            drivingDurationMinutes:
                route.durationMinutes,

            serviceDurationSeconds:
                totalServiceSeconds,

            serviceDurationMinutes:
                secondsToMinutes(
                    totalServiceSeconds
                ),

            totalEstimatedSeconds,

            totalEstimatedMinutes:
                secondsToMinutes(
                    totalEstimatedSeconds
                ),

            averageDrivingSpeedKmph
        },

        stopEstimates
    }
}

// ==================== CALCULATE ROUTING MATRIX ====================

const calculateRoutingMatrixService = async (
    waypoints
) => {

    const matrix =
        await calculateDistanceMatrixService(
            waypoints
        )

    return {

        ...matrix,

        distancesKm:
            matrix.distancesMeters.map(
                row => row.map(
                    value =>
                        value === null
                            ? null
                            : metersToKilometers(
                                value
                            )
                )
            ),

        durationsMinutes:
            matrix.durationsSeconds.map(
                row => row.map(
                    value =>
                        value === null
                            ? null
                            : secondsToMinutes(
                                value
                            )
                )
            )
    }
}

module.exports = {
    calculateRouteMetricsService,
    calculateRoutingMatrixService
}