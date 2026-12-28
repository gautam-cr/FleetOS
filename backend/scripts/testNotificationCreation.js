require("dotenv").config()

const mongoose = require("mongoose")
const assert = require("node:assert/strict")
const crypto = require("node:crypto")

const Notification = require("../models/notificationModel")
const Company = require("../models/companyModel")
const User = require("../models/userModel")
const Delivery = require("../models/deliveryModel")
const Trip = require("../models/tripModel")
const Driver = require("../models/driverModel")

const {
    createNotificationsService
} = require("../services/notificationServices")


const COMPANY_ID = "6b104797ecddcf8752e36ca4"

const TRIP_ID = "6b30fe8e066729447ea10b35"

const DELIVERY_ID = "6b30e42ce0aa113eadf894c9"

const RUN_ID = crypto.randomUUID()


const getRecipientIds = result => {

    return result.notifications.map(

        item => String(item.recipientId)

    ).sort()
}


const main = async () => {

    let session

    try {

        await mongoose.connect(
            process.env.CONNECTION_STRING
        )

        assert.equal(

            mongoose.connection.name,

            "FleetOs"

        )

        await Notification.createIndexes()

        session = await mongoose.startSession()

        session.startTransaction()

        const options = { session }

        const management = await User.find({

            companyId: COMPANY_ID,

            isActive: true,

            role: {
                $in: ["company_admin", "dispatcher"]
            }

        }).session(session).lean()

        assert.ok(management.length > 0)

        const managementIds = management.map(

            user => String(user._id)

        ).sort()


        // ==================== TEST 1: MANAGEMENT NOTIFICATIONS ====================

        const input = {

            companyId: COMPANY_ID,

            type: "route_deviation",

            resourceId: TRIP_ID,

            eventId: RUN_ID

        }

        const result = await createNotificationsService(

            input,
            options

        )

        assert.equal(

            result.createdCount,

            managementIds.length

        )

        assert.deepEqual(

            getRecipientIds(result),

            managementIds

        )

        console.log(
            "[PASS] Management-only notification creation"
        )


        // ==================== TEST 2: DUPLICATE PREVENTION ====================

        const duplicate = await createNotificationsService(

            input,
            options

        )

        assert.equal(
            duplicate.createdCount,
            0
        )

        assert.equal(

            duplicate.duplicateCount,

            managementIds.length

        )

        const storedCount = await Notification.countDocuments({

            companyId: COMPANY_ID,

            eventKey: result.eventKey

        }).session(session)

        assert.equal(

            storedCount,

            managementIds.length

        )

        console.log(
            "[PASS] Duplicate notification prevention"
        )


        // ==================== TEST 3: DRIVER RECIPIENT ====================

        const trip = await Trip.findOne({

            _id: TRIP_ID,

            companyId: COMPANY_ID

        }).session(session).lean()

        assert.ok(trip, "Trip E not found")

        const driver = await Driver.findOne({

            _id: trip.driverId,

            companyId: COMPANY_ID

        }).session(session).lean()

        assert.ok(driver, "Assigned driver not found")

        const driverNotification = await createNotificationsService({

            companyId: COMPANY_ID,

            type: "trip_assigned",

            resourceId: TRIP_ID,

            eventId: RUN_ID

        }, options)

        assert.deepEqual(

            getRecipientIds(driverNotification),

            [

                ...managementIds,

                String(driver.userId)

            ].sort()

        )

        console.log(
            "[PASS] Assigned driver notification"
        )


        // ==================== TEST 4: CUSTOMER RECIPIENT ====================

        const delivery = await Delivery.findOne({

            _id: DELIVERY_ID,

            companyId: COMPANY_ID

        }).session(session).lean()

        assert.ok(delivery, "Test delivery not found")

        const customerNotification = await createNotificationsService({

            companyId: COMPANY_ID,

            type: "delivery_assigned",

            resourceId: DELIVERY_ID,

            eventId: RUN_ID

        }, options)

        assert.deepEqual(

            getRecipientIds(customerNotification),

            [

                ...managementIds,

                String(delivery.customerId)

            ].sort()

        )

        console.log(
            "[PASS] Delivery customer ownership"
        )


        // ==================== TEST 5: TENANT ISOLATION ====================

        const otherCompany = await Company.findOne({

            _id: {
                $ne: COMPANY_ID
            },

            isActive: true

        }).session(session).lean()

        assert.ok(
            otherCompany,
            "Active Company B required"
        )

        await assert.rejects(

            createNotificationsService({

                ...input,

                companyId: otherCompany._id

            }, options),

            {
                statusCode: 404
            }

        )

        console.log(
            "[PASS] Cross-company resource isolation"
        )


        // ==================== TEST 6: INACTIVE ACCOUNT ====================

        await User.updateOne({

            _id: driver.userId,

            companyId: COMPANY_ID

        }, {

            $set: {
                isActive: false
            }

        }, {

            session

        })

        const inactiveResult = await createNotificationsService({

            companyId: COMPANY_ID,

            type: "trip_started",

            resourceId: TRIP_ID,

            eventId: RUN_ID

        }, options)

        assert.deepEqual(

            getRecipientIds(inactiveResult),

            managementIds

        )

        console.log(
            "[PASS] Inactive accounts excluded"
        )


        // ==================== TEST 7: ROLLBACK ====================

        await session.abortTransaction()

        const remaining = await Notification.countDocuments({

            eventKey: {

                $regex: RUN_ID

            }

        })

        assert.equal(remaining, 0)

        console.log(
            "[PASS] Test data rolled back"
        )

        console.log("\n==================================")

        console.log("ALL PHASE 12.2 TESTS PASSED")

        console.log("==================================")

    } finally {

        if (session) {

            if (session.inTransaction()) {

                await session.abortTransaction()

            }

            await session.endSession()
        }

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