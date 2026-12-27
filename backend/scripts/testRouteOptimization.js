require("dotenv").config()

const assert = require("node:assert/strict")

const {
    validateOptimizationStops,
    optimizeRouteOrder,
    isFeasibleOrder
} = require("../utils/routeOptimizationUtils")

const {
    optimizeMultiStopRouteService
} = require("../services/routeOptimizationServices")

// Synthetic delivery IDs.
// These do not reference actual database records.

const DELIVERY_A = "000000000000000000000001"
const DELIVERY_B = "000000000000000000000002"

const stops = [

    // Start: Aluva

    {
        waypointType: "start",
        latitude: 10.1076,
        longitude: 76.3516,
        estimatedServiceSeconds: 0
    },

    // Pickup A: Kakkanad

    {
        waypointType: "pickup",
        deliveryId: DELIVERY_A,
        latitude: 10.0159,
        longitude: 76.3419,
        estimatedServiceSeconds: 300
    },

    // Delivery A: Edappally

    {
        waypointType: "delivery",
        deliveryId: DELIVERY_A,
        latitude: 10.0261,
        longitude: 76.3125,
        estimatedServiceSeconds: 300
    },

    // Pickup B: Kalamassery

    {
        waypointType: "pickup",
        deliveryId: DELIVERY_B,
        latitude: 10.0554,
        longitude: 76.3220,
        estimatedServiceSeconds: 300
    },

    // Delivery B: Palarivattom

    {
        waypointType: "delivery",
        deliveryId: DELIVERY_B,
        latitude: 10.0057,
        longitude: 76.3047,
        estimatedServiceSeconds: 300
    },

    // Fixed end: Aluva

    {
        waypointType: "end",
        latitude: 10.1076,
        longitude: 76.3516,
        estimatedServiceSeconds: 0
    }
]

// ==================== TEST 1: OPTIMIZATION ALGORITHM ====================

const testOptimizationAlgorithm = async () => {

    const matrix = [

        [0, 20, 25, 5, 30, 0],

        [20, 0, 10, 15, 8, 20],

        [25, 10, 0, 20, 7, 25],

        [5, 15, 20, 0, 5, 5],

        [30, 8, 7, 5, 0, 30],

        [0, 20, 25, 5, 30, 0]
    ]

    const result =
        optimizeRouteOrder(stops, matrix)

    assert.equal(
        result.originalCost,
        85
    )

    assert.ok(
        result.optimizedCost <
        result.originalCost
    )

    assert.equal(
        result.isOptimized,
        true
    )

    assert.equal(
        result.optimizedOrder[0],
        0
    )

    assert.equal(
        result.optimizedOrder[
            result.optimizedOrder.length - 1
        ],
        5
    )

    const normalized =
        validateOptimizationStops(stops)

    assert.equal(
        isFeasibleOrder(
            result.optimizedOrder,
            normalized
        ),
        true
    )

    console.log(
        "PASS: Route optimization reduced cost"
    )

    console.log(
        "Original order:",
        result.originalOrder
    )

    console.log(
        "Optimized order:",
        result.optimizedOrder
    )

    console.log(
        "Original cost:",
        result.originalCost
    )

    console.log(
        "Optimized cost:",
        result.optimizedCost
    )

    console.log(
        "PASS: Fixed start and end preserved"
    )

    console.log(
        "PASS: Pickup-before-delivery constraints preserved"
    )

    // Reject an invalid original stop sequence.

    const invalidStops = [

        stops[0],
        stops[2],
        stops[1],
        stops[3],
        stops[4],
        stops[5]
    ]

    assert.throws(
        () => optimizeRouteOrder(
            invalidStops,
            matrix
        ),
        error =>
            error.statusCode === 400
    )

    console.log(
        "PASS: Delivery-before-pickup rejected"
    )

    // No outgoing road from the start.

    const unreachableMatrix = matrix.map(
        row => [...row]
    )

    unreachableMatrix[0] = [
        0, null, null, null, null, null
    ]

    assert.throws(
        () => optimizeRouteOrder(
            stops,
            unreachableMatrix
        ),
        error =>
            error.statusCode === 409
    )

    console.log(
        "PASS: Unreachable route rejected"
    )
}

// ==================== TEST 2: LIVE OSRM INTEGRATION ====================

const testLiveOptimization = async () => {

    const result =
        await optimizeMultiStopRouteService(
            stops,
            "duration"
        )

    assert.equal(
        result.provider,
        "osrm"
    )

    assert.equal(
        result.objective,
        "duration"
    )

    assert.equal(
        result.waypoints.length,
        6
    )

    assert.equal(
        result.optimizedRoute.legs.length,
        5
    )

    assert.equal(
        result.optimizedRoute.geometry.type,
        "LineString"
    )

    assert.ok(
        result.optimizedRoute.geometry
            .coordinates.length >= 2
    )

    assert.ok(
        result.optimizedRoute.durationSeconds <=
        result.originalRoute.durationSeconds
    )

    assert.ok(
        result.optimizedRoute.distanceMeters > 0
    )

    assert.equal(
        result.optimizedRoute.metrics
            .serviceDurationSeconds,
        1200
    )

    const normalized =
        validateOptimizationStops(stops)

    assert.equal(
        isFeasibleOrder(
            result.optimizedOrder,
            normalized
        ),
        true
    )

    console.log(
        "PASS: Live OSRM route calculated"
    )

    console.log(
        "PASS: Optimized route is feasible"
    )

    console.log(
        "PASS: Driving duration did not increase"
    )

    console.log(
        "PASS: Service durations preserved"
    )

    console.table({

        originalDistanceKm:
            result.originalRoute.distanceKm,

        optimizedDistanceKm:
            result.optimizedRoute.distanceKm,

        originalDurationMinutes:
            result.originalRoute.durationMinutes,

        optimizedDurationMinutes:
            result.optimizedRoute.durationMinutes,

        savedDistanceKm:
            result.savings.savedDistanceKm,

        savedDurationMinutes:
            result.savings.savedDurationMinutes,

        durationSavingsPercentage:
            result.savings.durationSavingsPercentage,

        isOptimized:
            result.isOptimized,

        algorithm:
            result.algorithm
    })

    console.log("\nFinal waypoint sequence:")

    console.table(
        result.waypoints.map(stop => ({

            sequence: stop.sequence,

            originalIndex: stop.originalIndex,

            type: stop.waypointType,

            deliveryId: stop.deliveryId,

            serviceSeconds:
                stop.estimatedServiceSeconds
        }))
    )
}

// ==================== RUN TESTS ====================

const run = async () => {

    console.log(
        "\nTEST 1: OPTIMIZATION ALGORITHM"
    )

    await testOptimizationAlgorithm()

    console.log(
        "\nTEST 2: LIVE OSRM INTEGRATION"
    )

    await testLiveOptimization()

    console.log(
        "\nAll Phase 11.4 tests passed"
    )
}

run().catch(error => {

    console.error(
        "FAIL:",
        error.message
    )

    process.exitCode = 1
})