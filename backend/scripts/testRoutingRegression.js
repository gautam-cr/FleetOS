const assert = require("node:assert/strict")

const { io } = require("socket.io-client")

const readline = require("node:readline/promises")

const rl = readline.createInterface({

    input: process.stdin,

    output: process.stdout

})

const SERVER = "http://localhost:5000"

const TRIP_ID = "6b30fe8e066729447ea10b35"

const COMPANY_ID = "6b104797ecddcf8752e36ca4"

const ROUTE_VERSION = 1

const eventNames = [

    "route:eta-updated",

    "route:deviation",

    "route:recovered",

    "geofence:entered",

    "geofence:exited"

]

const sockets = []

const receivedEvents = []

const unauthorizedEvents = []

const submittedLocations = new Map()

const sleep = ms => new Promise(
    resolve => setTimeout(resolve, ms)
)

const normalizeToken = token => token
    .trim()
    .replace(/^Bearer\s+/i, "")


// ==================== SOCKET CONNECTION ====================

const connectSocket = (name, token) => {

    const socket = io(SERVER, {

        auth: { token },

        autoConnect: false,

        reconnection: false,

        timeout: 10000

    })

    sockets.push(socket)

    for (const eventName of eventNames) {

        socket.on(eventName, payload => {

            const event = {
                eventName,
                payload
            }

            if (name !== "Admin A") {

                unauthorizedEvents.push(event)

                console.error(
                    `[FAIL] Unauthorized event: ${name}`
                )

                return
            }

            if (String(payload.tripId) === TRIP_ID) {

                receivedEvents.push(event)

                console.log(`[EVENT] ${eventName}`)
            }
        })
    }

    return new Promise((resolve, reject) => {

        socket.once("connect", () => {

            console.log(`${name} connected`)

            resolve(socket)
        })

        socket.once("connect_error", reject)

        socket.connect()
    })
}


// ==================== GPS SUBMISSION ====================

const sendGPS = async (
    endpoint,
    token,
    body,
    expectedStatus = 201
) => {

    const response = await fetch(endpoint, {

        method: "POST",

        headers: {

            "Content-Type": "application/json",

            Authorization: `Bearer ${token}`

        },

        body: JSON.stringify(body),

        signal: AbortSignal.timeout(15000)

    })

    const result = await response.json()

    assert.equal(

        response.status,

        expectedStatus,

        JSON.stringify(result)

    )

    assert.ok(result.gpsLocation?._id)

    const id = String(result.gpsLocation._id)

    submittedLocations.set(id, body)

    console.log(`GPS ${response.status}: ${id}`)

    return {
        id,
        result
    }
}


// ==================== GPS READING GROUP ====================

const sendGroup = async (
    endpoint,
    token,
    latitude,
    longitude,
    count = 3
) => {

    const ids = []

    for (let i = 0; i < count; i++) {

       const body = {

    latitude,

    longitude,

    accuracyMeters: 5,

    recordedAt: new Date().toISOString()

}
        const result = await sendGPS(

            endpoint,

            token,

            body

        )

        ids.push(result.id)

        await sleep(2000)
    }

    return ids
}


// ==================== WAIT FOR EXPECTED EVENT ====================

const waitForEvent = async (
    eventName,
    gpsIds,
    predicate = () => true
) => {

    const deadline = Date.now() + 10000

    while (Date.now() < deadline) {

        const event = receivedEvents.find(item =>

            item.eventName === eventName &&

            gpsIds.includes(
                String(item.payload.gpsLocationId)
            ) &&

            predicate(item.payload)

        )

        if (event) {

            assert.equal(

                String(event.payload.companyId),

                COMPANY_ID

            )

            assert.equal(

                Number(event.payload.routeVersion),

                ROUTE_VERSION

            )

            assert.ok(event.payload.eventId)

            console.log(`[PASS] ${eventName}`)

            return event
        }

        await sleep(250)
    }

    throw new Error(
        `Expected event not received: ${eventName}`
    )
}


// ==================== MAIN REGRESSION ====================

const main = async () => {

    try {

        const gpsPath = await rl.question(

            "Enter existing GPS POST endpoint path: "

        )

        const endpoint = new URL(
            gpsPath.trim(),
            SERVER
        )

        assert.equal(
            endpoint.origin,
            new URL(SERVER).origin
        )

        const adminAToken = normalizeToken(

            await rl.question(
                "Admin A access token: "
            )

        )

        const adminBToken = normalizeToken(

            await rl.question(
                "Admin B access token: "
            )

        )

        const driverToken = normalizeToken(

            await rl.question(
                "Driver A access token: "
            )

        )

        await connectSocket(
            "Admin A",
            adminAToken
        )

        await connectSocket(
            "Admin B",
            adminBToken
        )

        await connectSocket(
            "Driver A",
            driverToken
        )


        // Establish an on-route baseline.

        console.log("\nEstablishing on-route baseline...")

        await sendGroup(

            endpoint,

            driverToken,

            10.1076,

            76.3516

        )


        // TEST: Route deviation

        console.log("\nTesting route deviation...")

        const offRouteIds = await sendGroup(

            endpoint,

            driverToken,

            10.2,

            76.45

        )

        await waitForEvent(

            "route:deviation",

            offRouteIds

        )


        // TEST: Route recovery

        console.log("\nTesting route recovery...")

        const recoveryIds = await sendGroup(

            endpoint,

            driverToken,

            10.1076,

            76.3516

        )

        await waitForEvent(

            "route:recovered",

            recoveryIds

        )


        // TEST: Geofence entry

        console.log("\nTesting geofence entry...")

        const entryIds = await sendGroup(

            endpoint,

            driverToken,

            10.1,

            76.35

        )

        const entry = await waitForEvent(

            "geofence:entered",

            entryIds,

            payload => Boolean(payload.geofenceId)

        )


        // TEST: Geofence exit

        console.log("\nTesting geofence exit...")

        const exitIds = await sendGroup(

            endpoint,

            driverToken,

            10.1076,

            76.3516

        )

        const exit = await waitForEvent(

            "geofence:exited",

            exitIds,

            payload =>

                payload.geofenceId ===

                entry.payload.geofenceId

        )


        // TEST: Duplicate event suppression

        console.log("\nTesting duplicate suppression...")

        const originalId = String(

            exit.payload.gpsLocationId

        )

        const originalBody = submittedLocations.get(
            originalId
        )

        assert.ok(originalBody)

        const countBefore = receivedEvents.filter(

            item =>

                String(item.payload.gpsLocationId) ===

                originalId

        ).length

        const duplicate = await sendGPS(

            endpoint,

            driverToken,

            originalBody,

            200

        )

        assert.equal(duplicate.id, originalId)

        assert.equal(
            duplicate.result.duplicate,
            true
        )

        await sleep(3000)

        const countAfter = receivedEvents.filter(

            item =>

                String(item.payload.gpsLocationId) ===

                originalId

        ).length

        assert.equal(countAfter, countBefore)

        console.log("[PASS] Duplicate suppression")


        // TEST: Socket security

        assert.equal(unauthorizedEvents.length, 0)

        console.log("[PASS] Socket security")


        console.log("\n==============================")

        console.log("ALL ROUTING REGRESSION TESTS PASSED")

        console.log("==============================")

    } finally {

        sockets.forEach(socket => socket.disconnect())

        rl.close()

    }
}

main().catch(error => {

    console.error("\n[FAIL]", error.message)

    process.exitCode = 1

})