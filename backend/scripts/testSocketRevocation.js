const { io } = require("socket.io-client")
const assert = require("node:assert/strict")
const readline = require("node:readline/promises")

const BASE_URL = "http://localhost:5000"

const COMPANY_ID = "6b104797ecddcf8752e36ca4"
const DISPATCHER_ID = "6b2a367664d2a0866d8d7c12"

const rl = readline.createInterface({
    input: process.stdin,
    output: process.stdout
})

const sleep = ms => new Promise(
    resolve => setTimeout(resolve, ms)
)

let socket
let adminToken
let restoreRequired = false

const request = async (
    method, path, token, body
) => {

    const response = await fetch(
        BASE_URL + path,
        {
            method,
            headers: {
                Authorization: `Bearer ${token}`,
                "Content-Type": "application/json"
            },
            ...(body !== undefined
                ? { body: JSON.stringify(body) }
                : {})
        }
    )

    const data = await response.json()

    return {
        status: response.status,
        data
    }
}

const connectDispatcher = token => {

    return new Promise((resolve, reject) => {

        socket = io(BASE_URL, {
            auth: { token },
            transports: ["websocket"],
            reconnection: false,
            autoConnect: false
        })

        const timer = setTimeout(() => {
            socket.disconnect()
            reject(new Error("Connection timed out"))
        }, 10000)

        socket.once("socket:ready", data => {

            clearTimeout(timer)

            try {

                assert.equal(
                    data.user.userId,
                    DISPATCHER_ID
                )

                assert.equal(
                    data.user.companyId,
                    COMPANY_ID
                )

                assert.equal(
                    data.user.role,
                    "dispatcher"
                )

                resolve()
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

const run = async () => {

    adminToken = (
        await rl.question("Company Admin A token: ")
    ).trim()

    const dispatcherToken = (
        await rl.question("Dispatcher A token: ")
    ).trim()

    const driverToken = (
        await rl.question("Driver A token: ")
    ).trim()

    rl.close()

    const userPath = "/api/users/" + DISPATCHER_ID

    const initial = await request(
        "GET", userPath, adminToken
    )

    assert.equal(initial.status, 200)
    assert.equal(initial.data.user.isActive, true)
    assert.equal(initial.data.user.role, "dispatcher")
    assert.equal(initial.data.user.companyId, COMPANY_ID)

    await connectDispatcher(dispatcherToken)

    console.log("PASS: Dispatcher connected")

    const events = []
    let revoked = null
    let disconnected = false

    socket.on("gps:location", data => {
        events.push(data)
    })

    socket.on("auth:revoked", data => {
        revoked = data
    })

    socket.on("disconnect", () => {
        disconnected = true
    })

    restoreRequired = true

    const deactivated = await request(
        "PATCH",
        userPath + "/deactivate",
        adminToken
    )

    assert.equal(
        deactivated.status,
        200,
        JSON.stringify(deactivated.data)
    )

    const inactive = await request(
        "GET", userPath, adminToken
    )

    assert.equal(inactive.status, 200)
    assert.equal(inactive.data.user.isActive, false)

    console.log("PASS: Dispatcher deactivated")

    const gps = await request(
        "POST",
        "/api/gps/location",
        driverToken,
        {
            latitude: 10.065,
            longitude: 76.315,
            speedKmph: 32,
            heading: 245,
            accuracyMeters: 5,
            altitudeMeters: 19,
            recordedAt: new Date().toISOString()
        }
    )

    assert.equal(
        gps.status,
        201,
        JSON.stringify(gps.data)
    )

    const gpsId = String(
        gps.data.gpsLocation._id
    )

    await sleep(5000)

    assert.equal(
        revoked?.code,
        "ACCESS_REVOKED"
    )

    assert.equal(disconnected, true)

    assert.equal(
        events.filter(event =>
            event.gpsLocationId === gpsId
        ).length,
        0
    )

    console.log("PASS: Socket access revoked")
    console.log("PASS: Dispatcher disconnected")
    console.log("PASS: Unauthorized GPS event blocked")
}

run()
    .catch(error => {
        console.error("FAIL:", error.message)
        process.exitCode = 1
    })
    .finally(async () => {

        rl.close()

        if (socket) {
            socket.disconnect()
        }

        if (restoreRequired) {

            try {

                const userPath =
                    "/api/users/" + DISPATCHER_ID

                const restored = await request(
                    "PATCH",
                    userPath + "/activate",
                    adminToken
                )

                assert.equal(restored.status, 200)

                const verified = await request(
                    "GET", userPath, adminToken
                )

                assert.equal(verified.status, 200)
                assert.equal(
                    verified.data.user.isActive,
                    true
                )

                console.log(
                    "PASS: Dispatcher account restored"
                )
            }
            catch (error) {

                console.error(
                    "RESTORATION FAILED:",
                    error.message
                )

                console.error(
                    "Reactivate dispatcher manually"
                )

                process.exitCode = 1
            }
        }

        if (!process.exitCode) {
            console.log(
                "\nAll 6 socket revocation tests passed"
            )
        }
    })