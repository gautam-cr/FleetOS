
const { io } = require("socket.io-client")

const readline = require("readline")

const assert = require("node:assert/strict")


const serverUrl = "http://localhost:5000"

const companyAId = "6b104797ecddcf8752e36ca4"

const companyBId = "6b1047e0ecddcf8752e36ca6"

const tripId = "6b30e027e0aa113eadf894c4"

const vehicleId = "6b2e3f992c196f4cad4f3a98"


const rl = readline.createInterface({

    input: process.stdin,

    output: process.stdout
})


const ask = question => {

    return new Promise(resolve => {

        rl.question(question, resolve)
    })
}


const sockets = []

let finished = false

let timeoutTimer = null

let observationTimer = null

let readyCount = 0

let receivedByAdminA = false

let testStartedAt = null


// ==================== FINISH TEST ====================

const finish = (passed, message) => {

    if (finished) {

        return
    }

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


// ==================== CONNECT TEST SOCKET ====================

const connectSocket = (
    name,
    token,
    expectedRole,
    expectedCompanyId,
    expectedUserId
) => {

    const socket = io(serverUrl, {

        auth: {
            token
        },

        transports: ["websocket"],

        reconnection: false,

        autoConnect: false,

        timeout: 5000
    })

    sockets.push(socket)


    socket.on("socket:ready", data => {

        try {

            assert.equal(
                data.user.role,
                expectedRole
            )

            assert.equal(
                data.user.companyId,
                expectedCompanyId
            )

            if (expectedUserId) {

                assert.equal(
                    data.user.userId,
                    expectedUserId
                )
            }

            console.log(
                `${name} connected successfully`
            )

            readyCount++

            if (readyCount === 3) {

                testStartedAt = Date.now()

                console.log(

                    "\nAll three sockets connected."

                )

                console.log(

                    "Submit one fresh GPS location now."

                )

                console.log(

                    "Waiting for GPS broadcast...\n"
                )
            }

        } catch (error) {

            finish(false, error.message)
        }
    })


    socket.on("gps:location", data => {

        // Any GPS event delivered to the wrong
        // test recipient is a failure.

        if (name !== "Admin A") {

            return finish(

                false,

                `Unauthorized GPS event received by ${name}`
            )
        }


        if (!testStartedAt) {

            return
        }


        try {

            assert.equal(
                data.companyId,
                companyAId
            )

            if (
                data.tripId !== tripId ||
                data.vehicleId !== vehicleId
            ) {

                return
            }

            const recordedTime =
                new Date(data.recordedAt).getTime()

            if (
                !Number.isFinite(recordedTime) ||
                recordedTime < testStartedAt
            ) {

                return
            }

            assert.equal(data.latitude, 10.09)

            assert.equal(data.longitude, 76.34)

            assert.equal(data.speedKmph, 48)

            assert.ok(data.gpsLocationId)


            if (receivedByAdminA) {

                return
            }

            receivedByAdminA = true

            console.log(
                "\nAdmin A received GPS update:"
            )

            console.log(
                JSON.stringify(data, null, 4)
            )

            console.log(

                "\nObserving unauthorized sockets..."
            )


            // Allow time for unauthorized events
            // to arrive before declaring success.

            observationTimer = setTimeout(() => {

                finish(

                    true,

                    "GPS broadcast, tenant isolation " +
                    "and role restrictions passed"
                )

            }, 5000)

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

    const adminAToken = (

        await ask(
            "Paste Company Admin A access token: "
        )

    ).trim()

    const adminBToken = (

        await ask(
            "Paste Company Admin B access token: "
        )

    ).trim()

    const driverAToken = (

        await ask(
            "Paste Driver A access token: "
        )

    ).trim()


    rl.close()


    if (
        !adminAToken ||
        !adminBToken ||
        !driverAToken
    ) {

        return finish(
            false,
            "All three access tokens are required"
        )
    }


    timeoutTimer = setTimeout(() => {

        finish(

            false,

            "GPS broadcast test timed out"
        )

    }, 180000)


    connectSocket(

        "Admin A",

        adminAToken,

        "company_admin",

        companyAId,

        "6b104797ecddcf8752e36ca5"
    )


    connectSocket(

        "Admin B",

        adminBToken,

        "company_admin",

        companyBId
    )


    connectSocket(

        "Driver A",

        driverAToken,

        "driver",

        companyAId,

        "6b2a36b864d2a0866d8d7c13"
    )
}


startTest().catch(error => {

    finish(false, error.message)
})
