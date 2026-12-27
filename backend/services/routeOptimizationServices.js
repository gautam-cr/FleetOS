const createError = require("../utils/createError")

const {
    validateOptimizationStops,
    optimizeRouteOrder
} = require("../utils/routeOptimizationUtils")

const {
    roundNumber,
    metersToKilometers,
    secondsToMinutes
} = require("../utils/geoDistanceUtils")

const {
    calculateRouteMetricsService,
    calculateRoutingMatrixService
} = require("./routeCalculationServices")

// ==================== VALIDATE OBJECTIVE ====================

const validateObjective = objective => {

    const allowedObjectives = [
        "distance",
        "duration"
    ]

    if (!allowedObjectives.includes(objective)) {

        throw createError(
            "Invalid optimization objective",
            400
        )
    }

    return objective
}

// ==================== FORMAT COORDINATES ====================

const getCoordinates = stops => {

    return stops.map(stop => ({

        latitude: stop.latitude,
        longitude: stop.longitude
    }))
}

const getServiceDurations = stops => {

    return stops.map(
        stop => stop.estimatedServiceSeconds
    )
}

// ==================== CALCULATE SAVINGS ====================

const calculateSavings = (
    original, optimized
) => {

    const savedDistanceMeters =
        original.distanceMeters -
        optimized.distanceMeters

    const savedDurationSeconds =
        original.durationSeconds -
        optimized.durationSeconds

    const distanceSavingsPercentage =
        original.distanceMeters > 0
            ? roundNumber(
                savedDistanceMeters /
                original.distanceMeters * 100
            )
            : 0

    const durationSavingsPercentage =
        original.durationSeconds > 0
            ? roundNumber(
                savedDurationSeconds /
                original.durationSeconds * 100
            )
            : 0

    return {

        savedDistanceMeters:
            roundNumber(savedDistanceMeters),

        savedDistanceKm:
            metersToKilometers(
                savedDistanceMeters
            ),

        savedDurationSeconds:
            roundNumber(savedDurationSeconds),

        savedDurationMinutes:
            secondsToMinutes(
                savedDurationSeconds
            ),

        distanceSavingsPercentage,

        durationSavingsPercentage
    }
}

// ==================== GET OBJECTIVE COST ====================

const getRouteObjectiveCost = (
    route, objective
) => {

    return objective === "distance"
        ? route.distanceMeters
        : route.durationSeconds
}

// ==================== FORMAT OPTIMIZED STOPS ====================

const formatOrderedStops = (
    stops, route
) => {

    return stops.map((stop, index) => {

        const waypoint = route.waypoints[index]

        const estimate =
            route.stopEstimates[index]

        return {

            sequence: index,

            originalIndex: stop.originalIndex,

            waypointType: stop.waypointType,

            deliveryId: stop.deliveryId,

            requestedLocation: {

                type: "Point",

                coordinates: [
                    stop.longitude,
                    stop.latitude
                ]
            },

            snappedLocation: {

                type: "Point",

                coordinates: [
                    waypoint.snappedLocation.longitude,
                    waypoint.snappedLocation.latitude
                ]
            },

            snapDistanceMeters:
                waypoint.snapDistanceMeters,

            estimatedServiceSeconds:
                stop.estimatedServiceSeconds,

            name: waypoint.name,

            estimatedArrivalOffsetSeconds:
                estimate.estimatedArrivalOffsetSeconds,

            estimatedDepartureOffsetSeconds:
                estimate.estimatedDepartureOffsetSeconds
        }
    })
}

// ==================== OPTIMIZE MULTI-STOP ROUTE ====================

const optimizeMultiStopRouteService = async (
    inputStops,
    objective = "duration"
) => {

    const validatedObjective =
        validateObjective(objective)

    const stops =
        validateOptimizationStops(inputStops)

    const coordinates =
        getCoordinates(stops)

    // STEP 1: Calculate directional road costs.

    const matrix =
        await calculateRoutingMatrixService(
            coordinates
        )

    const costMatrix =
        validatedObjective === "distance"
            ? matrix.distancesMeters
            : matrix.durationsSeconds

    // STEP 2: Optimize the stop order.

    const optimization =
        optimizeRouteOrder(
            inputStops,
            costMatrix
        )

    // STEP 3: Calculate the original road route.

    const originalRoute =
        await calculateRouteMetricsService(
            coordinates,
            getServiceDurations(stops)
        )

    let finalRoute = originalRoute
    let finalStops = stops
    let algorithm = "none"
    let isOptimized = false

    // STEP 4: Calculate the candidate road route.

    if (optimization.isOptimized) {

        let candidateRoute = null

        try {

            candidateRoute =
                await calculateRouteMetricsService(

                    getCoordinates(
                        optimization.orderedStops
                    ),

                    getServiceDurations(
                        optimization.orderedStops
                    )
                )
        }
        catch (error) {

            // If the candidate cannot be routed,
            // retain the valid original route.

            if (error.statusCode !== 404) {
                throw error
            }
        }

        if (candidateRoute) {

            const originalCost =
                getRouteObjectiveCost(
                    originalRoute,
                    validatedObjective
                )

            const candidateCost =
                getRouteObjectiveCost(
                    candidateRoute,
                    validatedObjective
                )

            // Never accept a worse route for
            // the selected optimization objective.

            if (candidateCost < originalCost) {

                finalRoute = candidateRoute

                finalStops =
                    optimization.orderedStops

                algorithm =
                    optimization.algorithm

                isOptimized = true
            }
        }
    }

    const savings = calculateSavings(
        originalRoute,
        finalRoute
    )

    return {

        provider: finalRoute.provider,

        profile: finalRoute.profile,

        objective: validatedObjective,

        isOptimized,

        algorithm,

        originalOrder:
            optimization.originalOrder,

        optimizedOrder:
            finalStops.map(
                stop => stop.originalIndex
            ),

        originalRoute: {

            distanceMeters:
                originalRoute.distanceMeters,

            distanceKm:
                originalRoute.distanceKm,

            durationSeconds:
                originalRoute.durationSeconds,

            durationMinutes:
                originalRoute.durationMinutes,

            totalEstimatedSeconds:
                originalRoute.metrics
                    .totalEstimatedSeconds
        },

        optimizedRoute: {

            distanceMeters:
                finalRoute.distanceMeters,

            distanceKm:
                finalRoute.distanceKm,

            durationSeconds:
                finalRoute.durationSeconds,

            durationMinutes:
                finalRoute.durationMinutes,

            totalEstimatedSeconds:
                finalRoute.metrics
                    .totalEstimatedSeconds,

            totalEstimatedMinutes:
                finalRoute.metrics
                    .totalEstimatedMinutes,

            geometry:
                finalRoute.geometry,

            legs:
                finalRoute.legs,

            metrics:
                finalRoute.metrics,

            stopEstimates:
                finalRoute.stopEstimates
        },

        waypoints: formatOrderedStops(
            finalStops,
            finalRoute
        ),

        savings,

        matrixSummary: {

            waypointCount:
                matrix.waypointCount,

            allLocationsReachable:
                matrix.allLocationsReachable,

            unreachablePairs:
                matrix.unreachablePairs
        },

        calculatedAt:
            finalRoute.calculatedAt
    }
}

module.exports = {
    optimizeMultiStopRouteService
}