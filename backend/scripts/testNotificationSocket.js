require("dotenv").config()

const mongoose = require("mongoose")

const assert = require("node:assert/strict")

const crypto = require("node:crypto")

const jwt = require("jsonwebtoken")

const { io } = require("socket.io-client")

const readline = require("node:readline/promises")

const Notification = require("../models/notificationModel")

const {

    createNotificationsService

} = require("../services/notificationServices")


const SERVER = "http://localhost:5000"

const COMPANY_ID = "6b104797ecddcf8752e36ca4"

const TRIP_ID = "6b30fe8e066729447ea10b35"

const RUN_ID = crypto.randomUUID()

const eventKeys = [

    `route_deviation:trip:${TRIP_ID}:${RUN_ID}`,

    `trip_assigned:trip:${TRIP_ID}:${RUN_ID}`

]

const socketEvents = [

    "notification:new",

    "notification:read",

    "notification:unread-count"

]

const sockets = []

const receivedEvents = []

const rl = readline.createInterface({

    input: process.stdin,

    output: process.stdout

})

const sleep = ms => new Promise(

    resolve => setTimeout(resolve, ms)

)


// ==================== TOKEN INPUT ====================

const getToken = async (
    name,
    role
) => {

    const token = (

        await rl.question(`${name} access token: `)

    ).trim().replace(/^Bearer\s+/i, "")

    const decoded = jwt.decode(token)

    assert.ok(
        decoded,
        "Invalid access token"
    )

    assert.equal(
        decoded.role,
        role
    )

    return {

        name,

        token,

        decoded

    }
}


// ==================== CONNECT SOCKET ====================

const connectSocket = account => {

    const socket = io(SERVER, {

        auth: {

            token: account.token

        },

        autoConnect: false,

        reconnection: false,

        timeout: 10000

    })

    sockets.push(socket)

    for (const eventName of socketEvents) {

        socket.on(eventName, payload => {

            receivedEvents.push({

                userId: String(account.decoded.userId),

                name: account.name,

                eventName,

                payload

            })

            console.log(

                `[EVENT] ${account.name}: ${eventName}`

            )
        })
    }

    return new Promise((resolve, reject) => {

        socket.once("connect", () => {

            console.log(

                `${account.name} connected`

            )

            resolve(socket)
        })

        socket.once("connect_error", reject)

        socket.connect()
    })
}


// ==================== WAIT FOR EVENT ====================

const waitForEvent = async (
    account,
    eventName,
    notificationId,
    predicate = () => true
) => {

    const deadline = Date.now() + 15000

    while (Date.now() < deadline) {

        const event = receivedEvents.find(item =>

            item.name === account.name &&

            item.eventName === eventName &&

            String(item.payload.notificationId) ===

            String(notificationId) &&

            predicate(item.payload)

        )

        if (event) {

            return event.payload

        }

        await sleep(200)
    }

    throw new Error(

        `Event not received: ${account.name} - ${eventName}`

    )
}


// ==================== MAIN TEST ====================

const main = async () => {

    try {

        const adminA = await getToken(

            "Admin A",

            "company_admin"

        )

        const driverA = await getToken(

            "Driver A",

            "driver"

        )

        const adminB = await getToken(

            "Admin B",

            "company_admin"

        )

        assert.equal(

            String(adminA.decoded.companyId),

            COMPANY_ID

        )

        assert.equal(

            String(driverA.decoded.companyId),

            COMPANY_ID

        )

        assert.notEqual(

            String(adminB.decoded.companyId),

            COMPANY_ID

        )

        await mongoose.connect(

            process.env.CONNECTION_STRING

        )

        assert.equal(

            mongoose.connection.name,

            "FleetOs"

        )

        await connectSocket(adminA)

        await connectSocket(driverA)

        await connectSocket(adminB)


        // ==================== TEST 1: REAL-TIME DELIVERY ====================

        const input = {

            companyId: COMPANY_ID,

            resourceId: TRIP_ID,

            type: "route_deviation",

            eventId: RUN_ID

        }

        const deviation = await createNotificationsService(

            input

        )

        const adminNotification = deviation.notifications.find(

            item =>

                String(item.recipientId) ===

                String(adminA.decoded.userId)

        )

        assert.ok(adminNotification)

        await waitForEvent(

            adminA,

            "notification:new",

            adminNotification._id

        )

        console.log(

            "[PASS] Real-time management notification"

        )


        // ==================== TEST 2: PERSONAL DRIVER DELIVERY ====================

        const assignment = await createNotificationsService({

            companyId: COMPANY_ID,

            resourceId: TRIP_ID,

            type: "trip_assigned",

            eventId: RUN_ID

        })

        const driverNotification = assignment.notifications.find(

            item =>

                String(item.recipientId) ===

                String(driverA.decoded.userId)

        )

        assert.ok(driverNotification)

        await waitForEvent(

            driverA,

            "notification:new",

            driverNotification._id

        )

        await waitForEvent(

            driverA,

            "notification:unread-count",

            driverNotification._id,

            payload => payload.reason === "new"

        )

        console.log(

            "[PASS] Personal driver notification and unread badge"

        )


        // ==================== TEST 3: DUPLICATE SUPPRESSION ====================

        const countBefore = receivedEvents.filter(item =>

            item.eventName === "notification:new" &&

            String(item.payload.notificationId) ===

            String(adminNotification._id)

        ).length

        const duplicate = await createNotificationsService(

            input

        )

        assert.equal(

            duplicate.createdCount,

            0

        )

        await sleep(2000)

        const countAfter = receivedEvents.filter(item =>

            item.eventName === "notification:new" &&

            String(item.payload.notificationId) ===

            String(adminNotification._id)

        ).length

        assert.equal(

            countAfter,

            countBefore

        )

        console.log(

            "[PASS] Duplicate notification broadcast suppressed"

        )


        // ==================== TEST 4: REAL-TIME READ SYNCHRONIZATION ====================

        const response = await fetch(

            `${SERVER}/api/notifications/${adminNotification._id}/read`,

            {

                method: "PATCH",

                headers: {

                    Authorization: `Bearer ${adminA.token}`

                },

                signal: AbortSignal.timeout(15000)

            }

        )

        const result = await response.json()

        assert.equal(

            response.status,

            200,

            JSON.stringify(result)

        )

        const readEvent = await waitForEvent(

            adminA,

            "notification:read",

            adminNotification._id

        )

        assert.equal(

            readEvent.isRead,

            true

        )

        assert.equal(

            readEvent.readAt,

            result.notification.readAt

        )

        const countEvent = await waitForEvent(

            adminA,

            "notification:unread-count",

            adminNotification._id,

            payload => payload.reason === "read"

        )

        assert.equal(

            countEvent.unreadCount,

            result.unreadCount

        )

        console.log(

            "[PASS] Real-time read and unread count synchronization"

        )


        // ==================== TEST 5: SOCKET ISOLATION ====================

        const expectedRecipients = new Map()

        for (const notification of [

            ...deviation.notifications,

            ...assignment.notifications

        ]) {

            expectedRecipients.set(

                String(notification._id),

                String(notification.recipientId)

            )
        }

        await sleep(1000)

        for (const event of receivedEvents) {

            const notificationId = String(

                event.payload.notificationId

            )

            if (expectedRecipients.has(notificationId)) {

                assert.equal(

                    event.userId,

                    expectedRecipients.get(notificationId),

                    `Notification leaked to ${event.name}`

                )
            }
        }

        console.log(

            "[PASS] Recipient and cross-company socket isolation"

        )

        console.log("\n====================================")

        console.log("ALL PHASE 12.5 TESTS PASSED")

        console.log("====================================")

    } finally {

        sockets.forEach(socket => socket.disconnect())

        try {

            if (mongoose.connection.readyState === 1) {

                if (mongoose.connection.name === "FleetOs") {

                    await Notification.deleteMany({

                        companyId: COMPANY_ID,

                        eventKey: {

                            $in: eventKeys

                        }

                    })

                    console.log(

                        "[CLEANUP] Temporary notifications removed"

                    )
                }

                await mongoose.disconnect()
            }

        } finally {

            rl.close()

        }
    }
}

main().catch(error => {

    console.error(

        "[FAIL]",

        error.message

    )

    process.exitCode = 1

})