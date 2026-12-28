require("dotenv").config()

const mongoose = require("mongoose")

const assert = require("node:assert/strict")

const crypto = require("node:crypto")

const jwt = require("jsonwebtoken")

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

const rl = readline.createInterface({

    input: process.stdin,

    output: process.stdout

})


// ==================== HTTP REQUEST HELPER ====================

const request = async (
    path,
    token,
    expectedStatus = 200
) => {

    const response = await fetch(

        `${SERVER}${path}`,

        {

            headers: {

                Authorization: `Bearer ${token}`

            },

            signal: AbortSignal.timeout(15000)

        }
    )

    const text = await response.text()

    assert.equal(

        response.status,

        expectedStatus,

        text

    )

    return JSON.parse(text)
}


// ==================== TOKEN INPUT ====================

const getToken = async (label, role) => {

    const token = (

        await rl.question(`${label} access token: `)

    ).trim().replace(/^Bearer\s+/i, "")

    const decoded = jwt.decode(token)

    assert.ok(decoded, "Invalid access token")

    assert.equal(decoded.role, role)

    return {
        token,
        decoded
    }
}


// ==================== UNREAD COUNT HELPER ====================

const getUnreadCount = async token => {

    const result = await request(

        "/api/notifications/unread-count",

        token

    )

    return result.unreadCount

}


// ==================== MAIN TEST ====================

const main = async () => {

    try {

        const adminA = await getToken(

            "Company Admin A",

            "company_admin"

        )

        const driverA = await getToken(

            "Driver A",

            "driver"

        )

        const adminB = await getToken(

            "Company Admin B",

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


        // Record baseline unread counts.

        const adminBefore = await getUnreadCount(
            adminA.token
        )

        const driverBefore = await getUnreadCount(
            driverA.token
        )

        const companyBBefore = await getUnreadCount(
            adminB.token
        )


        // Create temporary test notifications.

        const deviation = await createNotificationsService({

            companyId: COMPANY_ID,

            resourceId: TRIP_ID,

            type: "route_deviation",

            eventId: RUN_ID

        })

        const tripAssigned = await createNotificationsService({

            companyId: COMPANY_ID,

            resourceId: TRIP_ID,

            type: "trip_assigned",

            eventId: RUN_ID

        })

        const adminNotification = deviation.notifications.find(

            item =>

                String(item.recipientId) ===

                String(adminA.decoded.userId)

        )

        const driverNotification = tripAssigned.notifications.find(

            item =>

                String(item.recipientId) ===

                String(driverA.decoded.userId)

        )

        assert.ok(adminNotification)

        assert.ok(driverNotification)

        console.log(
            "[PASS] Temporary notifications created"
        )


        // ==================== TEST 1: ADMIN RETRIEVAL ====================

        const adminResult = await request(

            "/api/notifications?type=route_deviation&status=unread&limit=100",

            adminA.token

        )

        assert.ok(

            adminResult.notifications.some(item =>

                String(item._id) ===

                String(adminNotification._id)

            )
        )

        const otherRecipients = new Set(

            deviation.notifications.filter(item =>

                String(item.recipientId) !==

                String(adminA.decoded.userId)

            ).map(item => String(item._id))

        )

        assert.ok(

            adminResult.notifications.every(item =>

                !otherRecipients.has(String(item._id))

            )
        )

        assert.ok(adminResult.pagination)

        console.log(
            "[PASS] Personal retrieval and filtering"
        )


        // ==================== TEST 2: DRIVER OWNERSHIP ====================

        const driverResult = await request(

            "/api/notifications?type=trip_assigned&status=unread",

            driverA.token

        )

        assert.ok(

            driverResult.notifications.some(item =>

                String(item._id) ===

                String(driverNotification._id)

            )
        )

        const restrictedResult = await request(

            "/api/notifications?type=route_deviation",

            driverA.token

        )

        assert.equal(
            restrictedResult.count,
            0
        )

        console.log(
            "[PASS] Driver notification restrictions"
        )


        // ==================== TEST 3: UNREAD COUNTS ====================

        const adminAfter = await getUnreadCount(
            adminA.token
        )

        const driverAfter = await getUnreadCount(
            driverA.token
        )

        assert.equal(
            adminAfter,
            adminBefore + 2
        )

        assert.equal(
            driverAfter,
            driverBefore + 1
        )

        console.log(
            "[PASS] Unread notification counts"
        )


        // ==================== TEST 4: TENANT ISOLATION ====================

        const companyBAfter = await getUnreadCount(
            adminB.token
        )

        assert.equal(

            companyBAfter,

            companyBBefore

        )

        const otherCompanyResult = await request(

            "/api/notifications?type=route_deviation&limit=100",

            adminB.token

        )

        assert.ok(

            otherCompanyResult.notifications.every(item =>

                String(item._id) !==

                String(adminNotification._id)

            )
        )

        console.log(
            "[PASS] Cross-company isolation"
        )


        // ==================== TEST 5: INVALID FILTER ====================

        await request(

            `/api/notifications?recipientId=${driverA.decoded.userId}`,

            adminA.token,

            400

        )

        console.log(
            "[PASS] Recipient override rejected"
        )


        console.log("\n==================================")

        console.log("ALL PHASE 12.3 API TESTS PASSED")

        console.log("==================================")

    } finally {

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