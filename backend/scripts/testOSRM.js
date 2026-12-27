require("dotenv").config()

const assert = require("node:assert/strict")

const {
    calculateRouteService
} = require("../services/osrmServices")

const run = async () => {

    // TEST 1: VALID ROAD ROUTE

    console.log(
        "Calculating Aluva to Edappally route..."
    )

    const route = await calculateRouteService([
        {
            latitude: 10.1076,
            longitude: 76.3516
        },
        {
            latitude: 10.0261,
            longitude: 76.3125
        }
    ])

    assert.equal(route.provider, "osrm")

    assert.ok(route.distanceMeters > 0)
    assert.ok(route.durationSeconds > 0)

    assert.equal(
        route.geometry.type,
        "LineString"
    )

    assert.ok(
        route.geometry.coordinates.length >= 2
    )

    assert.equal(route.waypointCount, 2)
    assert.equal(route.waypoints.length, 2)
    assert.equal(route.legs.length, 1)

    console.log("\nPASS: Road route calculated")

    console.table({
        provider: route.provider,
        distanceKm: route.distanceKm,
        durationMinutes: route.durationMinutes,
        waypoints: route.waypointCount,
        routeLegs: route.legs.length,
        geometryPoints:
            route.geometry.coordinates.length
    })

    // TEST 2: INVALID COORDINATE

    await assert.rejects(
        () => calculateRouteService([
            {
                latitude: 95,
                longitude: 76.3516
            },
            {
                latitude: 10.0261,
                longitude: 76.3125
            }
        ]),
        error =>
            error.statusCode === 400 &&
            error.message === "Invalid latitude"
    )

    console.log(
        "PASS: Invalid coordinate rejected"
    )

    console.log(
        "\nAll 2 OSRM integration tests passed"
    )
}

run().catch(error => {

    console.error(
        "FAIL:",
        error.message
    )

    process.exitCode = 1
})