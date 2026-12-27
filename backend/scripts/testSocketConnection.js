
const { io } = require("socket.io-client")

const readline = require("readline")

const assert = require("node:assert/strict")


const mode = process.argv[2]

const serverUrl = "http://localhost:5000"


// ==================== RUN SOCKET TEST ====================

const runTest = token => {

    const socket = io(serverUrl, {

        auth: token ? { token } : {},

        transports: ["websocket"],

        reconnection: false,

        autoConnect: false,

        timeout: 5000
    })


    let finished = false

    const timer = setTimeout(() => {

        finish(false, "Socket test timed out")

    }, 10000)


    const finish = (passed, message) => {

        if (finished) {

            return
        }

        finished = true

        clearTimeout(timer)

        socket.disconnect()

        console.log(
            `\n${passed ? "PASS" : "FAIL"}: ${message}`
        )

        process.exitCode = passed ? 0 : 1
    }


    socket.on("socket:ready", data => {

        console.log(
            JSON.stringify(data, null, 4)
        )

        if (mode === "missing") {

            return finish(
                false,
                "Unauthenticated socket was accepted"
            )
        }

        try {

            assert.equal(data.success, true)

            assert.equal(
                data.user.role,
                "company_admin"
            )

            assert.equal(
                data.user.companyId,
                "6b104797ecddcf8752e36ca4"
            )

            assert.equal(
                data.user.userId,
                "6b104797ecddcf8752e36ca5"
            )

            const expectedRooms = [

                `user:${data.user.userId}`,

                `company:${data.user.companyId}`,

                `company:${data.user.companyId}:management`
            ]

            assert.deepEqual(

                [...data.rooms].sort(),

                expectedRooms.sort()
            )

            finish(
                true,
                "Authentication and room assignment passed"
            )

        } catch (error) {

            finish(false, error.message)
        }
    })


    socket.on("connect_error", error => {

        console.log({

            message: error.message,

            code: error.data?.code
        })

        const passed =

            mode === "missing" &&

            error.data?.code === "TOKEN_REQUIRED"

        finish(

            passed,

            passed

                ? "Unauthenticated connection rejected"

                : error.message
        )
    })


    socket.connect()
}


// ==================== TEST MODE ====================

if (mode === "missing") {

    runTest(null)

} else if (mode === "valid") {

    const rl = readline.createInterface({

        input: process.stdin,

        output: process.stdout
    })

    rl.question(

        "Paste Company Admin A access token: ",

        token => {

            rl.close()

            runTest(token.trim())
        }
    )

} else {

    console.log(

        "Usage:\n" +

        "node scripts/testSocketConnection.js valid\n" +

        "node scripts/testSocketConnection.js missing"
    )

    process.exitCode = 1
}
