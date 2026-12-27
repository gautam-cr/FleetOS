require("dotenv").config()

const { io } = require("socket.io-client")
const jwt = require("jsonwebtoken")
const assert = require("node:assert/strict")
const readline = require("node:readline/promises")

const BASE_URL = "http://localhost:5000"

const COMPANY_ID = "6b104797ecddcf8752e36ca4"
const TRIP_ID = "6b30e027e0aa113eadf894c4"
const VEHICLE_ID = "6b2e3f992c196f4cad4f3a98"

const rl = readline.createInterface({
    input: process.stdin,
    output: process.stdout
})

const sockets = []

const sleep = ms => new Promise(
    resolve => setTimeout(resolve, ms)
)

const createSocket = token => {

    const socket = io(BASE_URL, {
        auth: { token },
        transports: ["websocket"],
        reconnection: false,
        autoConnect: false
    })

    sockets.push(socket)

    return socket
}

const expectRejection = (token, expectedCode) => {

    return new Promise((resolve, reject) => {

        const socket = createSocket(token)

        const timer = setTimeout(() => {
            socket.disconnect()
            reject(new Error("Socket test timed out"))
        }, 10000)

        socket.once("connect_error", error => {

            clearTimeout(timer)
            socket.disconnect()

            try {
                assert.equal(
                    error.data?.code,
                    expectedCode
                )

                console.log("PASS:", expectedCode)
                resolve()
            }
            catch (error) {
                reject(error)
            }
        })

        socket.once("connect", () => {

            clearTimeout(timer)
            socket.disconnect()

            reject(new Error(
                "Unauthorized socket connected"
            ))
        })

        socket.connect()
    })
}

const connectAuthorized = token => {

    return new Promise((resolve, reject) => {

        const socket = createSocket(token)

        const timer = setTimeout(() => {
            socket.disconnect()
            reject(new Error("Connection timed out"))
        }, 10000)

        socket.once("socket:ready", data => {

            clearTimeout(timer)

            try {

                assert.equal(
                    data.user.companyId,
                    COMPANY_ID
                )

                assert.equal(
                    data.user.role,
                    "company_admin"
                )

                resolve(socket)
            }
            catch (error) {
                reject(error)
            }
        })

        socket.once("connect_error", error => {
            clearTimeout(timer)
            reject(error)
        })

        socket.connect()
    })
}

const submitGPS = async (token, body) => {

    const response = await fetch(
        BASE_URL + "/api/gps/location",
        {
            method: "POST",
            headers: {
                Authorization: `Bearer ${token}`,
                "Content-Type": "application/json"
            },
            body: JSON.stringify(body)
        }
    )

    const data = await response.json()

    return {
        status: response.status,
        data
    }
}

const run = async () => {

    const adminToken = (
        await rl.question("Company Admin A token: ")
    ).trim()

    const driverToken = (
        await rl.question("Driver A token: ")
    ).trim()

    rl.close()

    // TEST 1: INVALID JWT

    await expectRejection(
        "invalid.jwt.token",
        "INVALID_TOKEN"
    )

    // TEST 2: EXPIRED JWT

    const decoded = jwt.verify(
        adminToken,
        process.env.ACCESS_TOKEN_SECRET,
        { algorithms: ["HS256"] }
    )

    const expiredToken = jwt.sign(
        {
            userId: decoded.userId,
            companyId: decoded.companyId,
            role: decoded.role,
            exp: Math.floor(Date.now() / 1000) - 60
        },
        process.env.ACCESS_TOKEN_SECRET,
        { algorithm: "HS256" }
    )

    await expectRejection(
        expiredToken,
        "TOKEN_EXPIRED"
    )

    // TEST 3: AUTHORIZED SOCKET

    const socket = await connectAuthorized(adminToken)

    console.log("PASS: Authorized management socket")

    const events = []

    socket.on("gps:location", event => {
        events.push(event)
    })

    // TEST 4: STALE GPS SUPPRESSION

    const staleThreshold = Number(
        process.env.GPS_STALE_THRESHOLD_SECONDS || 120
    )

    const staleAge = staleThreshold + 10

    assert.ok(
        staleAge < 300,
        "Stale test must fit GPS ingestion window"
    )

    const staleBody = {
        latitude: 10.071,
        longitude: 76.321,
        speedKmph: 30,
        heading: 240,
        accuracyMeters: 5,
        altitudeMeters: 18,
        recordedAt: new Date(
            Date.now() - staleAge * 1000
        ).toISOString()
    }

    const stale = await submitGPS(
        driverToken,
        staleBody
    )

    assert.equal(
        stale.status,
        201,
        JSON.stringify(stale.data)
    )

    assert.equal(
        stale.data.tracking.trackingStatus,
        "stale"
    )

    const staleId = String(
        stale.data.gpsLocation._id
    )

    await sleep(5000)

    assert.equal(
        events.filter(event =>
            event.gpsLocationId === staleId
        ).length,
        0
    )

    console.log("PASS: Stale GPS broadcast suppressed")

    // TEST 5: FRESH GPS BROADCAST

    const freshBody = {
        ...staleBody,
        latitude: 10.07,
        longitude: 76.32,
        recordedAt: new Date().toISOString()
    }

    const fresh = await submitGPS(
        driverToken,
        freshBody
    )

    assert.equal(
        fresh.status,
        201,
        JSON.stringify(fresh.data)
    )

    const freshId = String(
        fresh.data.gpsLocation._id
    )

    await sleep(5000)

    const freshEvents = events.filter(
        event => event.gpsLocationId === freshId
    )

    assert.equal(freshEvents.length, 1)

    assert.equal(
        freshEvents[0].companyId,
        COMPANY_ID
    )

    assert.equal(
        freshEvents[0].tripId,
        TRIP_ID
    )

    assert.equal(
        freshEvents[0].vehicleId,
        VEHICLE_ID
    )

    assert.equal(
        freshEvents[0].tracking.trackingStatus,
        "live"
    )

    console.log("PASS: Fresh GPS broadcast received")

    // TEST 6: DUPLICATE BROADCAST SUPPRESSION

    const duplicate = await submitGPS(
        driverToken,
        freshBody
    )

    assert.equal(duplicate.status, 200)

    assert.equal(
        duplicate.data.duplicate,
        true
    )

    assert.equal(
        String(duplicate.data.gpsLocation._id),
        freshId
    )

    await sleep(5000)

    assert.equal(
        events.filter(event =>
            event.gpsLocationId === freshId
        ).length,
        1
    )

    assert.equal(
        events.filter(event =>
            event.gpsLocationId === staleId
        ).length,
        0
    )

    console.log("PASS: Duplicate broadcast suppressed")

    console.log(
        "\nAll 6 final socket security tests passed"
    )
}

run()
    .catch(error => {
        console.error("FAIL:", error.message)
        process.exitCode = 1
    })
    .finally(() => {
        rl.close()

        sockets.forEach(socket => {
            socket.disconnect()
        })
    })