const { io } = require("socket.io-client")

const readline = require("node:readline/promises")

const rl = readline.createInterface({

    input: process.stdin,

    output: process.stdout

})

const SERVER_URL = "http://localhost:5000"

const TRIP_ID = "6b30fe8e066729447ea10b35"

const events = [

    "route:eta-updated",

    "geofence:entered",

    "geofence:exited",

    "route:deviation",

    "route:recovered"

]

const sockets = []

const received = new Set()

let unauthorizedEvents = 0


const connectSocket = (name, token) => {

    const socket = io(SERVER_URL, {

        auth: {
            token: token.trim().replace(/^Bearer\s+/i, "")
        },

        autoConnect: false,

        reconnection: false,

        timeout: 10000

    })

    sockets.push(socket)

    for (const eventName of events) {

        socket.on(eventName, payload => {

            if (name !== "Admin A") {

                unauthorizedEvents++

                console.error(

                    `[FAIL] Unauthorized event: ${name}`,

                    eventName

                )

                return
            }

            if (String(payload.tripId) !== TRIP_ID) {

                return
            }

            received.add(eventName)

            console.log(
                `\n[PASS] ${eventName}`
            )

            console.log(
                JSON.stringify(payload, null, 2)
            )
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


const main = async () => {

    try {

        const adminAToken = await rl.question(

            "Company Admin A access token: "

        )

        const adminBToken = await rl.question(

            "Company Admin B access token: "

        )

        const driverToken = await rl.question(

            "Driver A access token: "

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

        console.log("\nListening for routing events...")

        console.log("Press Enter to finish testing.")

        await rl.question("")

        console.log("\n===== TEST SUMMARY =====")

        for (const eventName of events) {

            console.log(

                received.has(eventName)

                    ? `[PASS] ${eventName}`

                    : `[NOT OBSERVED] ${eventName}`

            )
        }

        console.log(

            unauthorizedEvents === 0

                ? "[PASS] Unauthorized event isolation"

                : "[FAIL] Unauthorized event isolation"

        )

    } finally {

        sockets.forEach(socket => socket.disconnect())

        rl.close()

    }
}

main().catch(error => {

    console.error("Test failed:", error.message)

    process.exitCode = 1

})