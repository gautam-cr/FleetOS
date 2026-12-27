const createError = require("./createError")
const routingConfig = require("../config/routing")

const {
    validateCoordinate
} = require("./routingValidationUtils")

const MAX_OPTIMIZATION_PASSES = 50
const EPSILON = 0.000001

// ==================== VALIDATE STOPS ====================

const validateOptimizationStops = stops => {

    if (
        !Array.isArray(stops) ||
        stops.length < 2 ||
        stops.length > routingConfig.maxWaypoints
    ) {
        throw createError(
            "Invalid optimization stop count",
            400
        )
    }

    const allowedFields = [
        "waypointType",
        "deliveryId",
        "latitude",
        "longitude",
        "estimatedServiceSeconds"
    ]

    const allowedTypes = [
        "start",
        "pickup",
        "delivery",
        "end"
    ]

    const normalized = stops.map((stop, index) => {

        if (
            !stop ||
            typeof stop !== "object" ||
            Array.isArray(stop)
        ) {
            throw createError("Invalid route stop", 400)
        }

        if (
            Object.keys(stop).some(
                field => !allowedFields.includes(field)
            )
        ) {
            throw createError(
                "Invalid route stop fields",
                400
            )
        }

        const {
            waypointType,
            latitude,
            longitude
        } = stop

        const deliveryId = stop.deliveryId ?? null

        const estimatedServiceSeconds =
            stop.estimatedServiceSeconds ?? 0

        if (!allowedTypes.includes(waypointType)) {
            throw createError(
                "Invalid waypoint type",
                400
            )
        }

        if (
            (index === 0 && waypointType !== "start") ||
            (index !== 0 && waypointType === "start") ||
            (
                waypointType === "end" &&
                index !== stops.length - 1
            )
        ) {
            throw createError(
                "Invalid start or end position",
                400
            )
        }

        if (
            !Number.isSafeInteger(
                estimatedServiceSeconds
            ) ||
            estimatedServiceSeconds < 0 ||
            estimatedServiceSeconds > 86400
        ) {
            throw createError(
                "Invalid stop service duration",
                400
            )
        }

        if (
            waypointType === "start" &&
            estimatedServiceSeconds !== 0
        ) {
            throw createError(
                "Start service duration must be zero",
                400
            )
        }

        if (
            ["pickup", "delivery"].includes(
                waypointType
            )
        ) {
            if (
                typeof deliveryId !== "string" ||
                !/^[a-fA-F0-9]{24}$/.test(deliveryId)
            ) {
                throw createError(
                    "Invalid delivery ID",
                    400
                )
            }
        }
        else if (deliveryId !== null) {

            throw createError(
                "Start and end cannot reference deliveries",
                400
            )
        }

        const coordinate = validateCoordinate({
            latitude,
            longitude
        })

        return {
            originalIndex: index,
            waypointType,

            deliveryId: deliveryId === null
                ? null
                : deliveryId.toLowerCase(),

            ...coordinate,
            estimatedServiceSeconds
        }
    })

    // Each delivery must have exactly one pickup
    // and one corresponding delivery stop.

    const deliveryPairs = new Map()

    for (const stop of normalized) {

        if (!stop.deliveryId) continue

        if (!deliveryPairs.has(stop.deliveryId)) {

            deliveryPairs.set(stop.deliveryId, {
                pickup: null,
                delivery: null
            })
        }

        const pair = deliveryPairs.get(
            stop.deliveryId
        )

        if (pair[stop.waypointType] !== null) {

            throw createError(
                "Duplicate pickup or delivery stop",
                400
            )
        }

        pair[stop.waypointType] =
            stop.originalIndex
    }

    if (deliveryPairs.size === 0) {

        throw createError(
            "At least one delivery is required",
            400
        )
    }

    for (const pair of deliveryPairs.values()) {

        if (
            pair.pickup === null ||
            pair.delivery === null
        ) {
            throw createError(
                "Each delivery requires a pickup and delivery stop",
                400
            )
        }

        if (pair.pickup >= pair.delivery) {

            throw createError(
                "Pickup must occur before delivery",
                400
            )
        }
    }

    return normalized
}

// ==================== VALIDATE MATRIX ====================

const validateCostMatrix = (matrix, size) => {

    const valid =
        Array.isArray(matrix) &&
        matrix.length === size &&
        matrix.every(row =>
            Array.isArray(row) &&
            row.length === size &&
            row.every(value =>
                value === null ||
                (
                    typeof value === "number" &&
                    Number.isFinite(value) &&
                    value >= 0
                )
            )
        )

    if (!valid) {

        throw createError(
            "Invalid optimization cost matrix",
            502
        )
    }
}

// ==================== CALCULATE ROUTE COST ====================

const calculateRouteCost = (order, matrix) => {

    let totalCost = 0

    for (let i = 1; i < order.length; i++) {

        const cost =
            matrix[order[i - 1]][order[i]]

        if (
            typeof cost !== "number" ||
            !Number.isFinite(cost) ||
            cost < 0
        ) {
            return Infinity
        }

        totalCost += cost
    }

    return totalCost
}

// ==================== VALIDATE ROUTE ORDER ====================

const isFeasibleOrder = (order, stops) => {

    if (
        !Array.isArray(order) ||
        order.length !== stops.length ||
        new Set(order).size !== stops.length ||
        order[0] !== 0
    ) {
        return false
    }

    const pickedUp = new Set()

    for (let i = 0; i < order.length; i++) {

        const index = order[i]

        if (
            !Number.isSafeInteger(index) ||
            index < 0 ||
            index >= stops.length
        ) {
            return false
        }

        const stop = stops[index]

        if (
            stop.waypointType === "end" &&
            i !== order.length - 1
        ) {
            return false
        }

        if (stop.waypointType === "pickup") {

            pickedUp.add(stop.deliveryId)
        }

        if (
            stop.waypointType === "delivery" &&
            !pickedUp.has(stop.deliveryId)
        ) {
            return false
        }
    }

    return true
}

// ==================== NEAREST NEIGHBOR ====================

const buildNearestNeighborOrder = (
    stops, matrix
) => {

    const order = [0]

    const pickedUp = new Set()

    const endIndex = stops.findIndex(
        stop => stop.waypointType === "end"
    )

    const remaining = new Set(
        stops.map((stop, index) => index)
            .filter(index =>
                index !== 0 &&
                index !== endIndex
            )
    )

    let currentIndex = 0

    while (remaining.size > 0) {

        let nearestIndex = null
        let nearestCost = Infinity

        for (const index of remaining) {

            const stop = stops[index]

            // A delivery becomes eligible only
            // after its pickup has been visited.

            if (
                stop.waypointType === "delivery" &&
                !pickedUp.has(stop.deliveryId)
            ) {
                continue
            }

            const cost =
                matrix[currentIndex][index]

            if (
                cost === null ||
                !Number.isFinite(cost)
            ) {
                continue
            }

            if (cost < nearestCost) {

                nearestCost = cost
                nearestIndex = index
            }
        }

        if (nearestIndex === null) {

            // Greedy algorithm reached a dead end.
            return null
        }

        order.push(nearestIndex)

        remaining.delete(nearestIndex)

        const selectedStop = stops[nearestIndex]

        if (
            selectedStop.waypointType === "pickup"
        ) {
            pickedUp.add(
                selectedStop.deliveryId
            )
        }

        currentIndex = nearestIndex
    }

    if (endIndex !== -1) {

        order.push(endIndex)
    }

    if (
        !isFeasibleOrder(order, stops) ||
        !Number.isFinite(
            calculateRouteCost(order, matrix)
        )
    ) {
        return null
    }

    return order
}

// ==================== CONSTRAINED 2-OPT ====================

const improveRouteWith2Opt = (
    initialOrder, stops, matrix
) => {

    let bestOrder = [...initialOrder]

    let bestCost = calculateRouteCost(
        bestOrder,
        matrix
    )

    const hasFixedEnd =
        stops[stops.length - 1].waypointType ===
        "end"

    const lastMovableIndex = hasFixedEnd
        ? bestOrder.length - 2
        : bestOrder.length - 1

    let passes = 0
    let improved = true

    while (
        improved &&
        passes < MAX_OPTIMIZATION_PASSES
    ) {

        improved = false
        passes++

        for (
            let i = 1;
            i < lastMovableIndex;
            i++
        ) {

            for (
                let j = i + 1;
                j <= lastMovableIndex;
                j++
            ) {

                const candidate = [

                    ...bestOrder.slice(0, i),

                    ...bestOrder
                        .slice(i, j + 1)
                        .reverse(),

                    ...bestOrder.slice(j + 1)
                ]

                if (
                    !isFeasibleOrder(
                        candidate,
                        stops
                    )
                ) {
                    continue
                }

                // Recalculate the entire route cost.
                // OSRM matrices can be asymmetric.

                const candidateCost =
                    calculateRouteCost(
                        candidate,
                        matrix
                    )

                if (
                    candidateCost + EPSILON <
                    bestCost
                ) {

                    bestOrder = candidate
                    bestCost = candidateCost
                    improved = true
                }
            }
        }
    }

    return {
        order: bestOrder,
        cost: bestCost,
        passes
    }
}

// ==================== OPTIMIZE ROUTE ORDER ====================

const optimizeRouteOrder = (
    inputStops, matrix
) => {

    const stops =
        validateOptimizationStops(inputStops)

    validateCostMatrix(
        matrix,
        stops.length
    )

    const originalOrder = stops.map(
        (stop, index) => index
    )

    const originalCost = calculateRouteCost(
        originalOrder,
        matrix
    )

    const nearestOrder =
        buildNearestNeighborOrder(
            stops,
            matrix
        )

    const candidates = []

    if (Number.isFinite(originalCost)) {

        candidates.push({
            order: originalOrder,
            cost: originalCost,
            algorithm: "none"
        })
    }

    if (nearestOrder) {

        candidates.push({
            order: nearestOrder,

            cost: calculateRouteCost(
                nearestOrder,
                matrix
            ),

            algorithm: "nearest_neighbor"
        })
    }

    // Improve both feasible starting solutions.

    const initialCandidates = [...candidates]

    for (const candidate of initialCandidates) {

        const improved =
            improveRouteWith2Opt(
                candidate.order,
                stops,
                matrix
            )

        if (
            improved.cost + EPSILON <
            candidate.cost
        ) {

            candidates.push({
                ...improved,
                algorithm: "nearest_neighbor_2opt"
            })
        }
    }

    if (candidates.length === 0) {

        throw createError(
            "Unable to construct a feasible route",
            409
        )
    }

    candidates.sort(
        (a, b) => a.cost - b.cost
    )

    const best = candidates[0]

    const isOptimized =
        best.order.some(
            (index, position) =>
                index !== originalOrder[position]
        )

    return {

        originalOrder,

        optimizedOrder: best.order,

        originalCost: Number.isFinite(originalCost)
            ? originalCost
            : null,

        optimizedCost: best.cost,

        isOptimized,

        algorithm: isOptimized
            ? best.algorithm
            : "none",

        orderedStops: best.order.map(
            index => stops[index]
        )
    }
}

module.exports = {
    validateOptimizationStops,
    calculateRouteCost,
    isFeasibleOrder,
    optimizeRouteOrder
}