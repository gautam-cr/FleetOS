require("dotenv").config()

const mongoose = require("mongoose")
const assert = require("node:assert/strict")

const TripRoute = require("../models/tripRouteModel")

// ==================== INDEX VERIFICATION ====================

const verifyIndexes = async () => {

    await TripRoute.init()

    await TripRoute.createIndexes()

    const indexes =
        await TripRoute.collection.indexes()

    const expectedIndexes = {

        _id_: {
            _id: 1
        },

        unique_trip_route_version: {
            companyId: 1,
            tripId: 1,
            version: -1
        },

        unique_current_trip_route: {
            companyId: 1,
            tripId: 1
        },

        vehicle_route_history: {
            companyId: 1,
            vehicleId: 1,
            calculatedAt: -1
        },

        driver_route_history: {
            companyId: 1,
            driverId: 1,
            calculatedAt: -1
        },

        company_route_history: {
            companyId: 1,
            calculatedAt: -1
        },

        company_route_geospatial: {
            companyId: 1,
            geometry: "2dsphere"
        }
    }

    for (
        const [name, key] of
        Object.entries(expectedIndexes)
    ) {

        const index = indexes.find(
            item => item.name === name
        )

        assert.ok(
            index,
            `Missing index: ${name}`
        )

        assert.deepEqual(
            Object.entries(index.key),
            Object.entries(key),
            `Invalid index definition: ${name}`
        )

        console.log(`PASS: ${name}`)
    }

    const versionIndex = indexes.find(
        index =>
            index.name ===
            "unique_trip_route_version"
    )

    assert.equal(versionIndex.unique, true)

    const currentIndex = indexes.find(
        index =>
            index.name ===
            "unique_current_trip_route"
    )

    assert.equal(currentIndex.unique, true)

    assert.deepEqual(
        currentIndex.partialFilterExpression,
        { isCurrent: true }
    )

    console.log(
        "\nPASS: All 7 required indexes verified"
    )
}

// ==================== MODEL VALIDATION ====================

const verifyModel = async () => {

    const createId = () =>
        new mongoose.Types.ObjectId()

    const validRoute = {

        companyId: createId(),
        tripId: createId(),
        driverId: createId(),
        vehicleId: createId(),

        version: 1,
        isCurrent: true,

        generationType: "initial",
        previousRouteId: null,

        provider: "osrm",
        profile: "driving",

        waypoints: [
            {
                sequence: 0,
                waypointType: "start",

                requestedLocation: {
                    type: "Point",
                    coordinates: [76.3516, 10.1076]
                },

                snappedLocation: {
                    type: "Point",
                    coordinates: [76.3516, 10.1076]
                },

                snapDistanceMeters: 0
            },
            {
                sequence: 1,
                waypointType: "delivery",
                deliveryId: createId(),

                requestedLocation: {
                    type: "Point",
                    coordinates: [76.3125, 10.0261]
                },

                snappedLocation: {
                    type: "Point",
                    coordinates: [76.3125, 10.0261]
                },

                snapDistanceMeters: 0
            }
        ],

        legs: [
            {
                legNumber: 1,
                fromWaypointIndex: 0,
                toWaypointIndex: 1,
                distanceMeters: 15000,
                durationSeconds: 1800
            }
        ],

        geometry: {
            type: "LineString",
            coordinates: [
                [76.3516, 10.1076],
                [76.3125, 10.0261]
            ]
        },

        distanceMeters: 15000,
        durationSeconds: 1800,

        calculatedAt: new Date(),
        createdBy: createId()
    }

    const route = new TripRoute(validRoute)

    await route.validate()

    console.log(
        "PASS: Valid route document accepted"
    )

    const invalidRoute = new TripRoute({
        ...validRoute,
        legs: []
    })

    await assert.rejects(
        () => invalidRoute.validate(),
        error =>
            error.name === "ValidationError" &&
            Boolean(error.errors.legs)
    )

    console.log(
        "PASS: Invalid route leg count rejected"
    )

    const invalidVersion = new TripRoute({
        ...validRoute,
        version: 2
    })

    await assert.rejects(
        () => invalidVersion.validate(),
        error =>
            error.name === "ValidationError" &&
            Boolean(error.errors.version)
    )

    console.log(
        "PASS: Invalid route version rejected"
    )

    console.log(
        "\nPASS: Route model validation verified"
    )
}

// ==================== RUN TESTS ====================

const run = async () => {

    if (!process.env.CONNECTION_STRING) {
        throw new Error(
            "CONNECTION_STRING is missing"
        )
    }

    await mongoose.connect(
        process.env.CONNECTION_STRING,
        {
            serverSelectionTimeoutMS: 10000
        }
    )

    console.log(
        "Connected to database:",
        mongoose.connection.name
    )

    console.log("\nTEST 1: DATABASE INDEXES")

    await verifyIndexes()

    console.log("\nTEST 2: MODEL VALIDATION")

    await verifyModel()

    console.log(
        "\nAll Phase 11.2 tests passed"
    )
}

run()
    .catch(error => {

        console.error(
            "FAIL:",
            error.message
        )

        process.exitCode = 1
    })
    .finally(async () => {

        await mongoose.disconnect()
    })