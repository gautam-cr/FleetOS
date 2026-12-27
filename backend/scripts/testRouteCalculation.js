require("dotenv").config()

const assert = require("node:assert/strict")

const {
    calculateHaversineDistance
} = require("../utils/geoDistanceUtils")

const {
    calculateRouteMetricsService,
    calculateRoutingMatrixService
} = require("../services/routeCalculationServices")

const locations = [

    // Aluva
    {
        latitude: 10.1076,
        longitude: 76.3516
    },

    // Edappally
    {
        latitude: 10.0261,
        longitude: 76.3125
    },

    // Kakkanad
    {
        latitude: 10.0159,
        longitude: 76.3419
    }
]

// ==================== TEST 1: ROUTE METRICS ====================

const testRouteMetrics = async () => {

    const zeroDistance =
        calculateHaversineDistance(
            locations[0],
            locations[0]
        )

    assert.equal(zeroDistance, 0)

    const distance =
        calculateHaversineDistance(
            {
                latitude: 0,
                longitude: 0
            },
            {
                latitude: 0,
                longitude: 1
            }
        )

    assert.ok(
        Math.abs(distance - 111195) < 2
    )

    console.log(
        "PASS: Haversine distance calculation"
    )

    const route =
        await calculateRouteMetricsService(
            locations,
            [0, 600, 300]
        )

    assert.equal(route.waypointCount, 3)
    assert.equal(route.legs.length, 2)

    assert.ok(route.distanceMeters > 0)
    assert.ok(route.durationSeconds > 0)

    assert.ok(
        route.metrics.straightLineDistanceMeters > 0
    )

    assert.equal(
        route.metrics.serviceDurationSeconds,
        900
    )

    assert.equal(
        route.metrics.totalEstimatedSeconds,
        route.durationSeconds + 900
    )

    assert.equal(
        route.stopEstimates.length,
        3
    )

    assert.equal(
        route.stopEstimates[0]
            .estimatedArrivalOffsetSeconds,
        0
    )

    assert.ok(
        Math.abs(
            route.stopEstimates[1]
                .estimatedDepartureOffsetSeconds -
            route.stopEstimates[1]
                .estimatedArrivalOffsetSeconds -
            600
        ) < 0.02
    )

    assert.ok(
        Math.abs(
            route.stopEstimates[2]
                .estimatedArrivalOffsetSeconds -
            route.legs[0].durationSeconds -
            600 -
            route.legs[1].durationSeconds
        ) < 0.02
    )

    console.log(
        "PASS: Multi-stop road route calculated"
    )

    console.log(
        "PASS: Service duration and stop estimates verified"
    )

    console.table(route.metrics)

    await assert.rejects(
        () => calculateRouteMetricsService(
            locations,
            [0, -600, 300]
        ),
        error =>
            error.statusCode === 400
    )

    console.log(
        "PASS: Invalid service duration rejected"
    )
}

// ==================== TEST 2: DISTANCE MATRIX ====================

const testDistanceMatrix = async () => {

    const matrix =
        await calculateRoutingMatrixService(
            locations
        )

    assert.equal(matrix.waypointCount, 3)

    assert.equal(
        matrix.distancesMeters.length,
        3
    )

    assert.equal(
        matrix.durationsSeconds.length,
        3
    )

    assert.equal(
        matrix.allLocationsReachable,
        true
    )

    assert.equal(
        matrix.unreachablePairs.length,
        0
    )

    for (let from = 0; from < 3; from++) {

        assert.equal(
            matrix.distancesMeters[from].length,
            3
        )

        assert.equal(
            matrix.durationsSeconds[from].length,
            3
        )

        for (let to = 0; to < 3; to++) {

            const distance =
                matrix.distancesMeters[from][to]

            const duration =
                matrix.durationsSeconds[from][to]

            if (from === to) {

                assert.equal(distance, 0)
                assert.equal(duration, 0)
            }
            else {

                assert.ok(distance > 0)
                assert.ok(duration > 0)
            }
        }
    }

    console.log(
        "PASS: 3x3 distance and duration matrices verified"
    )

    console.log("\nDistance matrix (km):")

    console.table(matrix.distancesKm)

    console.log("\nDuration matrix (minutes):")

    console.table(matrix.durationsMinutes)

    console.log(
        "PASS: All test locations reachable"
    )
}

// ==================== RUN TESTS ====================

const run = async () => {

    console.log("\nTEST 1: ROUTE METRICS")

    await testRouteMetrics()

    console.log("\nTEST 2: DISTANCE MATRIX")

    await testDistanceMatrix()

    console.log(
        "\nAll Phase 11.3 tests passed"
    )
}

run().catch(error => {

    console.error(
        "FAIL:",
        error.message
    )

    process.exitCode = 1
})