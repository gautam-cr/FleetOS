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


// ==================== REQUEST HELPER ====================

const request = async (
    path,
    token,
    method = "GET",
    expectedStatus = 200
) => {

    const response = await fetch(

        `${SERVER}${path}`,

        {

            method,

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

    assert.ok(
        decoded,
        "Invalid access token"
    )

    assert.equal(decoded.role, role)

    return {

        token,

        decoded

    }
}


// ==================== UNREAD COUNT ====================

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


        // Safety: do not mark existing unread notifications
        // as read during the test.

        const baseline = await getUnreadCount(
            adminA.token
        )

        assert.equal(

            baseline,

            0,

            "Admin A must have no existing unread notifications before this test"

        )


        // ==================== CREATE TEMPORARY NOTIFICATIONS ====================

        const deviation = await createNotificationsService({

            companyId: COMPANY_ID,

            resourceId: TRIP_ID,

            type: "route_deviation",

            eventId: RUN_ID

        })

        const assignment = await createNotificationsService({

            companyId: COMPANY_ID,

            resourceId: TRIP_ID,

            type: "trip_assigned",

            eventId: RUN_ID

        })

        const adminUserId = String(

            adminA.decoded.userId

        )

        const driverUserId = String(

            driverA.decoded.userId

        )

        const firstNotification = deviation.notifications.find(

            item => String(item.recipientId) === adminUserId

        )

        const secondNotification = assignment.notifications.find(

            item => String(item.recipientId) === adminUserId

        )

        const driverNotification = assignment.notifications.find(

            item => String(item.recipientId) === driverUserId

        )

        assert.ok(firstNotification)

        assert.ok(secondNotification)

        assert.ok(driverNotification)

        assert.equal(

            await getUnreadCount(adminA.token),

            2

        )

        console.log(
            "[PASS] Temporary notifications created"
        )


        // ==================== TEST 1: MARK SINGLE AS READ ====================

        const result = await request(

            `/api/notifications/${firstNotification._id}/read`,

            adminA.token,

            "PATCH"

        )

        assert.equal(

            result.notification.isRead,

            true

        )

        assert.ok(result.notification.readAt)

        assert.equal(result.alreadyRead, false)

        assert.equal(result.unreadCount, 1)

        console.log(
            "[PASS] Mark single notification as read"
        )


        // ==================== TEST 2: IDEMPOTENCY ====================

        const repeatedResult = await request(

            `/api/notifications/${firstNotification._id}/read`,

            adminA.token,

            "PATCH"

        )

        assert.equal(
            repeatedResult.alreadyRead,
            true
        )

        assert.equal(

            repeatedResult.notification.readAt,

            result.notification.readAt

        )

        assert.equal(

            repeatedResult.unreadCount,

            1

        )

        console.log(
            "[PASS] Original read timestamp preserved"
        )


        // ==================== TEST 3: RECIPIENT OWNERSHIP ====================

        // Admin cannot mark the driver's notification.

        await request(

            `/api/notifications/${driverNotification._id}/read`,

            adminA.token,

            "PATCH",

            404

        )

        // Driver cannot mark the admin's notification.

        await request(

            `/api/notifications/${secondNotification._id}/read`,

            driverA.token,

            "PATCH",

            404

        )

        console.log(
            "[PASS] Same-company recipient isolation"
        )


        // ==================== TEST 4: CROSS-COMPANY ACCESS ====================

        await request(

            `/api/notifications/${secondNotification._id}/read`,

            adminB.token,

            "PATCH",

            404

        )

        console.log(
            "[PASS] Cross-company read operation blocked"
        )


        // ==================== TEST 5: MARK ALL AS READ ====================

        // Verify that only our temporary notification
        // remains unread before marking all.

        const pending = await request(

            "/api/notifications?status=unread&limit=100",

            adminA.token

        )

        assert.equal(

            pending.pagination.totalNotifications,

            1

        )

        assert.equal(

            String(pending.notifications[0]._id),

            String(secondNotification._id)

        )

        const allRead = await request(

            "/api/notifications/read-all",

            adminA.token,

            "PATCH"

        )

        assert.equal(
            allRead.markedCount,
            1
        )

        assert.equal(
            allRead.unreadCount,
            0
        )

        const secondRecord = await Notification.findById(

            secondNotification._id

        ).lean()

        assert.ok(secondRecord.readAt)

        const driverRecord = await Notification.findById(

            driverNotification._id

        ).lean()

        assert.equal(
            driverRecord.readAt,
            null
        )

        console.log(
            "[PASS] Mark all personal notifications as read"
        )


        // ==================== TEST 6: UNREAD COUNT ====================

        assert.equal(

            await getUnreadCount(adminA.token),

            0

        )

        const repeatedAll = await request(

            "/api/notifications/read-all",

            adminA.token,

            "PATCH"

        )

        assert.equal(repeatedAll.markedCount, 0)

        assert.equal(repeatedAll.unreadCount, 0)

        console.log(

            "[PASS] Unread count and repeated mark-all verified"

        )

        console.log("\n==================================")

        console.log("ALL PHASE 12.4 TESTS PASSED")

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