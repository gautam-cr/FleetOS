const assert = require("node:assert/strict")
const SwaggerParser = require("@apidevtools/swagger-parser")
const { io } = require("socket.io-client")

const document = require("../docs/openapi")
const socketEvents = require("../docs/socketEvents")

const BASE_URL = (
    process.env.TEST_BASE_URL ||
    "http://localhost:5000"
).replace(/\/$/, "")

let passed = 0

const test = async (name, handler) => {

    await handler()

    passed++

    console.log(`[PASS] ${name}`)
}

const expectedRoutes = [

    ["post", "/api/gps/location", ["driver"]],

    [
        "get",
        "/api/gps/me/trip/latest",
        ["driver"]
    ],

    [
        "get",
        "/api/gps/me/deliveries/{deliveryId}/latest",
        ["customer"]
    ],

    [
        "get",
        "/api/gps/vehicles/{vehicleId}/latest",
        ["company_admin", "dispatcher"]
    ],

    [
        "get",
        "/api/gps/vehicles/{vehicleId}/history",
        ["company_admin", "dispatcher"]
    ],

    ...[
        ["post", "generate"],
        ["get", "current"],
        ["get", "history"],
        ["get", "eta"],
        ["get", "geofences"],
        ["get", "deviation"]
    ].map(([method, endpoint]) => [
        method,
        `/api/routes/trips/{tripId}/${endpoint}`,
        ["company_admin", "dispatcher"]
    ])
]

const testSocketAuthentication = () => {

    return new Promise((resolve, reject) => {

        const socket = io(BASE_URL, {
            auth: {},
            autoConnect: false,
            reconnection: false,
            forceNew: true,
            timeout: 5000
        })

        let timer

        const cleanup = () => {
            clearTimeout(timer)
            socket.disconnect()
        }

        timer = setTimeout(() => {
            cleanup()
            reject(new Error("Socket authentication test timed out"))
        }, 8000)

        socket.once("connect", () => {
            cleanup()
            reject(new Error(
                "Unauthenticated socket was allowed"
            ))
        })

        socket.once("connect_error", error => {

            cleanup()

            try {

                assert.equal(
                    error.data?.code,
                    "TOKEN_REQUIRED"
                )

                resolve()

            } catch (err) {
                reject(err)
            }
        })

        socket.connect()
    })
}

const run = async () => {

    console.log(
        "\nFleetOS Phase 15.6 Tracking Documentation Tests\n"
    )

    // TEST 1

    await test("OpenAPI validation and unique operations", async () => {

        await SwaggerParser.validate(
            structuredClone(document)
        )

        const methods = [
            "get",
            "post",
            "put",
            "patch",
            "delete"
        ]

        const operations = Object.values(
            document.paths
        ).flatMap(path => {

            return Object.entries(path)
                .filter(([method]) => methods.includes(method))
                .map(([, operation]) => operation)
        })

        const ids = operations.map(
            operation => operation.operationId
        )

        assert.ok(ids.every(Boolean))

        assert.equal(
            new Set(ids).size,
            ids.length
        )

        assert.ok(
            operations.length >= 75,
            `Expected at least 75 operations, found ${operations.length}`
        )

        console.log(
            `       Documented operations: ${operations.length}`
        )
    })

    // TEST 2

    await test("GPS and routing endpoint RBAC documentation", async () => {

        for (const [method, path, roles] of expectedRoutes) {

            const operation = document.paths[path]?.[method]

            assert.ok(
                operation,
                `Missing ${method.toUpperCase()} ${path}`
            )

            assert.deepEqual(
                [...operation["x-roles"]].sort(),
                [...roles].sort()
            )

            assert.ok(
                operation.security.some(
                    security => "bearerAuth" in security
                )
            )
        }

        const gpsOperation =
            document.paths["/api/gps/location"].post

        assert.ok(gpsOperation.responses[200])
        assert.ok(gpsOperation.responses[201])
        assert.ok(gpsOperation.responses[409])

        const schema =
            document.components.schemas.RecordGPSRequest

        assert.equal(schema.additionalProperties, false)

        assert.deepEqual(
            Object.keys(schema.properties).sort(),
            [
                "latitude",
                "longitude",
                "speedKmph",
                "heading",
                "accuracyMeters",
                "altitudeMeters",
                "recordedAt"
            ].sort()
        )

        assert.ok(!schema.properties.tripId)
        assert.ok(!schema.properties.companyId)
        assert.ok(!schema.properties.driverId)
        assert.ok(!schema.properties.vehicleId)
    })

    // TEST 3

    await test("Socket event documentation and customer privacy", async () => {

        assert.deepEqual(
            document["x-socket-io"],
            socketEvents
        )

        const events = socketEvents.events

        const requiredEvents = [
            "socket:ready",
            "auth:expired",
            "auth:revoked",
            "gps:location",
            "gps:trip-location",
            "gps:delivery-location",
            "route:eta-updated",
            "geofence:entered",
            "geofence:exited",
            "route:deviation",
            "route:recovered",
            "notification:new",
            "notification:read",
            "notification:unread-count"
        ]

        for (const event of requiredEvents) {
            assert.ok(events[event], `Missing event ${event}`)
        }

        const customerEvent =
            events["gps:delivery-location"]

        assert.deepEqual(
            customerEvent.roles,
            ["customer"]
        )

        for (const field of [
            "companyId",
            "driverId",
            "vehicleId",
            "tripId"
        ]) {

            assert.ok(
                !customerEvent.fields.includes(field),
                `Private field exposed: ${field}`
            )
        }

        assert.deepEqual(
            events["gps:location"].roles,
            ["company_admin", "dispatcher"]
        )

        assert.deepEqual(
            events["gps:trip-location"].roles,
            ["driver"]
        )

        assert.equal(
            socketEvents.rooms.clientManaged,
            false
        )
    })

    // TEST 4

    await test("Live documentation and authentication protection", async () => {

        const docsResponse = await fetch(
            `${BASE_URL}/openapi.json`
        )

        assert.equal(docsResponse.status, 200)

        const liveDocument = await docsResponse.json()

        assert.deepEqual(
            liveDocument["x-socket-io"],
            socketEvents
        )

        const paths = [
            "/api/gps/me/trip/latest",
            "/api/gps/vehicles/507f1f77bcf86cd799439011/latest",
            "/api/routes/trips/507f1f77bcf86cd799439011/current"
        ]

        for (const path of paths) {

            const response = await fetch(
                `${BASE_URL}${path}`
            )

            assert.equal(
                response.status,
                401,
                `Authentication failed for ${path}`
            )
        }

        await testSocketAuthentication()
    })

    console.log(
        `\nPhase 15.6: ${passed}/4 essential tests passed.`
    )
}

run().catch(error => {

    console.error("\n[FAIL]", error.message)

    process.exitCode = 1
})