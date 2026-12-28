require("dotenv").config()

const mongoose = require("mongoose")

const assert = require("node:assert/strict")

const Notification = require(
    "../models/notificationModel"
)

const Alert = require(
    "../models/alertModel"
)

const COMPANY_ID = "6b104797ecddcf8752e36ca4"

const ADMIN_ID = "6b104797ecddcf8752e36ca5"

const TRIP_ID = "6b30fe8e066729447ea10b35"


const main = async () => {

    try {

        // ==================== DATABASE CONNECTION ====================

        assert.ok(

            process.env.CONNECTION_STRING,

            "MongoDB connection string is missing"

        )

        await mongoose.connect(

            process.env.CONNECTION_STRING,

            {

                autoIndex: false,

                autoCreate: false

            }

        )

        assert.equal(

            mongoose.connection.name,

            "FleetOs",

            "Incorrect test database"

        )

        console.log("[PASS] MongoDB connected")


        // ==================== CREATE INDEXES ====================

        await Notification.createIndexes()

        await Alert.createIndexes()

        const notificationIndexes =

            await Notification.collection.indexes()

        const alertIndexes =

            await Alert.collection.indexes()

        assert.ok(

            notificationIndexes.some(index =>

                index.name ===

                "unique_recipient_notification" &&

                index.unique === true

            )

        )

        assert.ok(

            alertIndexes.some(index =>

                index.name ===

                "unique_active_alert" &&

                index.unique === true &&

                Boolean(index.partialFilterExpression)

            )

        )

        assert.ok(notificationIndexes.length >= 4)

        assert.ok(alertIndexes.length >= 5)

        console.log(

            "[PASS] Notification indexes:",

            notificationIndexes.length

        )

        console.log(

            "[PASS] Alert indexes:",

            alertIndexes.length

        )


        // ==================== VALID NOTIFICATION ====================

        const notification = new Notification({

            companyId: COMPANY_ID,

            recipientId: ADMIN_ID,

            type: "route_deviation",

            title: "Route deviation detected",

            message: "Vehicle has left the planned route",

            priority: "high",

            resourceType: "trip",

            resourceId: TRIP_ID,

            eventKey: "phase12-notification-test"

        })

        await notification.validate()

        assert.equal(notification.readAt, null)

        console.log(

            "[PASS] Valid notification model"

        )


        // ==================== INVALID NOTIFICATION ====================

        const invalidNotification =

            new Notification({

                ...notification.toObject(),

                priority: "invalid_priority"

            })

        await assert.rejects(

            invalidNotification.validate(),

            {

                name: "ValidationError"

            }

        )

        console.log(

            "[PASS] Invalid notification rejected"

        )


        // ==================== VALID ALERT ====================

        const alert = new Alert({

            companyId: COMPANY_ID,

            type: "route_deviation",

            title: "Route deviation detected",

            message: "Trip E is outside its planned route",

            severity: "high",

            resourceType: "trip",

            resourceId: TRIP_ID,

            deduplicationKey:

                `route_deviation:trip:${TRIP_ID}`

        })

        await alert.validate()

        assert.equal(alert.status, "open")

        console.log(

            "[PASS] Valid alert model"

        )


        // ==================== INVALID ALERT LIFECYCLE ====================

        alert.status = "acknowledged"

        await assert.rejects(

            alert.validate(),

            {

                name: "ValidationError"

            }

        )

        console.log(

            "[PASS] Invalid acknowledgment rejected"

        )


        // ==================== VALID ACKNOWLEDGMENT ====================

        alert.acknowledgedBy = ADMIN_ID

        alert.acknowledgedAt = new Date()

        await alert.validate()

        console.log(

            "[PASS] Valid acknowledgment"

        )


        // ==================== VALID RESOLUTION ====================

        alert.status = "resolved"

        alert.resolvedBy = ADMIN_ID

        alert.resolvedAt = new Date()

        alert.resolutionReason = "Vehicle recovered"

        await alert.validate()

        console.log(

            "[PASS] Valid alert resolution"

        )


        console.log("\n====================================")

        console.log("ALL PHASE 12.1 TESTS PASSED")

        console.log("====================================")

    } finally {

        await mongoose.disconnect()

    }
}

main().catch(error => {

    console.error(

        "[FAIL]",

        error.message

    )

    process.exitCode = 1

})