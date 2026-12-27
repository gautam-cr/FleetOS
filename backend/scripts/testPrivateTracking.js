
const { io } = require("socket.io-client")
const readline = require("readline")
const assert = require("node:assert/strict")

const serverUrl = "http://localhost:5000"

const companyId = "6b104797ecddcf8752e36ca4"
const tripId = "6b30e027e0aa113eadf894c4"
const deliveryId = "6b30dfe8e0aa113eadf894c3"

const driverUserId = "6b2a36b864d2a0866d8d7c13"
const customerUserId = "6b2a36c764d2a0866d8d7c14"

const rl = readline.createInterface({
    input: process.stdin,
    output: process.stdout
})

const ask = question => new Promise(resolve => {
    rl.question(question, resolve)
})

const sockets = []

let finished = false
let timeoutTimer = null
let observationTimer = null
let readyCount = 0
let startedAt = null
let driverReceived = false
let customerReceived = false
let driverGPSId = null
let customerGPSId = null


// ==================== FINISH TEST ====================

const finish = (passed, message) => {

    if (finished) return

    finished = true

    clearTimeout(timeoutTimer)
    clearTimeout(observationTimer)

    for (const socket of sockets) {

        socket.disconnect()
    }

    rl.close()

    console.log(
        `\n${passed ? "PASS" : "FAIL"}: ${message}`
    )

    process.exitCode = passed ? 0 : 1
}


// ==================== CHECK TEST COMPLETION ====================

const checkCompletion = () => {

    if (
        driverReceived &&
        customerReceived &&
        !observationTimer
    ) {

        assert.equal(driverGPSId, customerGPSId)

        console.log(
            "Observing unauthorized driver..."
        )

        observationTimer = setTimeout(() => {

            finish(
                true,
                "Private tracking and ownership isolation passed"
            )

        }, 5000)
    }
}


// ==================== CONNECT SOCKET ====================

const connectSocket = (
    name,
    token,
    role,
    expectedUserId
) => {

    const socket = io(serverUrl, {
        auth: { token },
        transports: ["websocket"],
        reconnection: false,
        autoConnect: false,
        timeout: 5000
    })

    sockets.push(socket)

    socket.on("socket:ready", data => {

        try {

            assert.equal(data.user.role, role)

            assert.equal(
                data.user.companyId,
                companyId
            )

            if (expectedUserId) {

                assert.equal(
                    data.user.userId,
                    expectedUserId
                )
            }

            if (name === "Other Driver") {

                assert.notEqual(
                    data.user.userId,
                    driverUserId
                )
            }

            console.log(`${name} connected`)

            readyCount++

            if (readyCount === 3) {

                startedAt = Date.now()

                console.log(
                    "\nAll sockets ready. Submit GPS now."
                )
            }

        } catch (error) {

            finish(false, error.message)
        }
    })


    socket.on("gps:location", () => {

        finish(
            false,
            `${name} received management GPS data`
        )
    })


    socket.on("gps:trip-location", data => {

        try {

            assert.equal(name, "Assigned Driver")

            if (!startedAt) return

            if (
                new Date(data.recordedAt).getTime() <
                startedAt
            ) return

            assert.equal(data.tripId, tripId)
            assert.equal(data.latitude, 10.085)
            assert.equal(data.longitude, 76.335)
            assert.ok(data.gpsLocationId)

            driverGPSId = data.gpsLocationId
            driverReceived = true

            console.log(
                "\nAssigned driver received private GPS:"
            )

            console.log(data)

            checkCompletion()

        } catch (error) {

            finish(false, error.message)
        }
    })


    socket.on("gps:delivery-location", data => {

        try {

            assert.equal(name, "Customer")

            if (!startedAt) return

            if (
                new Date(data.recordedAt).getTime() <
                startedAt
            ) return

            assert.equal(
                data.deliveryId,
                deliveryId
            )

            assert.equal(data.latitude, 10.085)
            assert.equal(data.longitude, 76.335)

            assert.ok(data.gpsLocationId)

            assert.equal(data.driverId, undefined)
            assert.equal(data.vehicleId, undefined)
            assert.equal(data.tripId, undefined)
            assert.equal(data.companyId, undefined)

            customerGPSId = data.gpsLocationId
            customerReceived = true

            console.log(
                "\nCustomer received private GPS:"
            )

            console.log(data)

            checkCompletion()

        } catch (error) {

            finish(false, error.message)
        }
    })


    socket.on("connect_error", error => {

        finish(
            false,
            `${name}: ${error.message}`
        )
    })


    socket.on("disconnect", reason => {

        if (!finished) {

            finish(
                false,
                `${name} disconnected: ${reason}`
            )
        }
    })

    socket.connect()
}


// ==================== START TEST ====================

const startTest = async () => {

    const driverToken = (
        await ask("Paste Driver A access token: ")
    ).trim()

    const customerToken = (
        await ask("Paste Customer A access token: ")
    ).trim()

    const otherDriverToken = (
        await ask("Paste Company A second driver token: ")
    ).trim()

    rl.close()

    if (
        !driverToken ||
        !customerToken ||
        !otherDriverToken
    ) {

        return finish(
            false,
            "All three tokens are required"
        )
    }

    timeoutTimer = setTimeout(() => {

        finish(false, "Private tracking test timed out")

    }, 180000)

    connectSocket(
        "Assigned Driver",
        driverToken,
        "driver",
        driverUserId
    )

    connectSocket(
        "Customer",
        customerToken,
        "customer",
        customerUserId
    )

    connectSocket(
        "Other Driver",
        otherDriverToken,
        "driver"
    )
}

startTest().catch(error => {

    finish(false, error.message)
})
