require("dotenv").config()

const mongoose = require("mongoose")

const assert = require("node:assert/strict")

const Alert = require("../models/alertModel")

const Notification = require("../models/notificationModel")

const Driver = require("../models/driverModel")

const Vehicle = require("../models/vehicleModel")

const User = require("../models/userModel")

const {

    getExpiryStatus,

    evaluateDriverExpiryService,

    evaluateVehicleExpiryService

} = require("../services/expiryAlertServices")


const COMPANY_ID = "6b104797ecddcf8752e36ca4"

const DRIVER_ID = "6b2cca2894e626ecd55f8d75"

const VEHICLE_ID = "6b2e3f992c196f4cad4f3a98"

const DAY_MS = 24 * 60 * 60 * 1000

const now = new Date()


const getDateOffset = days => {

    const today = new Date(

        now.getTime() + 330 * 60 * 1000

    ).toISOString().slice(0, 10)

    return new Date(

        new Date(today).getTime() +

        days * DAY_MS

    )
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

        session = await mongoose.startSession()

        session.startTransaction()

        const options = {

            session,

            asOf: now

        }

        const managementCount = await User.countDocuments({

            companyId: COMPANY_ID,

            isActive: true,

            role: {

                $in: ["company_admin", "dispatcher"]

            }

        }).session(session)

        assert.ok(managementCount > 0)


        // Avoid changing existing active expiry alerts.

        const existing = await Alert.exists({

            companyId: COMPANY_ID,

            deduplicationKey: {

                $in: [

                    `expiry:driver:${DRIVER_ID}:license`,

                    `expiry:vehicle:${VEHICLE_ID}:insurance`

                ]

            },

            status: {

                $in: ["open", "acknowledged"]

            }

        }).session(session)

        assert.ok(

            !existing,

            "Existing active expiry alert found; test stopped"

        )


        // ==================== TEST 1: DATE CLASSIFICATION ====================

        assert.equal(

            getExpiryStatus(getDateOffset(31), now).status,

            "valid"

        )

        assert.equal(

            getExpiryStatus(getDateOffset(30), now).status,

            "expiring_soon"

        )

        assert.equal(

            getExpiryStatus(getDateOffset(0), now).status,

            "expiring_soon"

        )

        assert.equal(

            getExpiryStatus(getDateOffset(-1), now).status,

            "expired"

        )

        console.log(

            "[PASS] Expiry date classification"

        )


        // ==================== TEST 2: LICENSE WARNING ====================

        await Driver.updateOne({

            _id: DRIVER_ID,

            companyId: COMPANY_ID

        }, {

            $set: {

                licenseExpiry: getDateOffset(5)

            }

        }, { session })

        const warning = await evaluateDriverExpiryService(

            COMPANY_ID,

            DRIVER_ID,

            options

        )

        assert.equal(warning.action, "opened")

        const driverAlert = await Alert.findById(

            warning.alertId

        ).session(session).lean()

        assert.equal(

            driverAlert.type,

            "license_expiring"

        )

        assert.equal(driverAlert.severity, "high")

        const warningNotifications = await Notification.countDocuments({

            companyId: COMPANY_ID,

            alertId: driverAlert._id,

            type: "license_expiring"

        }).session(session)

        assert.equal(

            warningNotifications,

            managementCount + 1

        )

        console.log(

            "[PASS] Driver license expiry warning and notifications"

        )


        // ==================== TEST 3: DUPLICATE SUPPRESSION ====================

        const repeated = await evaluateDriverExpiryService(

            COMPANY_ID,

            DRIVER_ID,

            options

        )

        assert.equal(

            repeated.action,

            "unchanged"

        )

        assert.equal(

            String(repeated.alertId),

            String(driverAlert._id)

        )

        const repeatedCount = await Notification.countDocuments({

            companyId: COMPANY_ID,

            alertId: driverAlert._id,

            type: "license_expiring"

        }).session(session)

        assert.equal(

            repeatedCount,

            warningNotifications

        )

        console.log(

            "[PASS] Duplicate expiry alert suppression"

        )


        // ==================== TEST 4: AUTOMATIC ESCALATION ====================

        // Simulate six days passing without changing
        // the license expiry date.

        const simulatedFuture = new Date(

            now.getTime() + 6 * DAY_MS

        )

        const escalated = await evaluateDriverExpiryService(

            COMPANY_ID,

            DRIVER_ID,

            {

                session,

                asOf: simulatedFuture

            }

        )

        assert.equal(

            escalated.action,

            "escalated"

        )

        assert.equal(

            String(escalated.alertId),

            String(driverAlert._id)

        )

        const criticalAlert = await Alert.findById(

            driverAlert._id

        ).session(session).lean()

        assert.equal(

            criticalAlert.type,

            "license_expired"

        )

        assert.equal(

            criticalAlert.severity,

            "critical"

        )

        const escalationNotifications =

            await Notification.countDocuments({

                companyId: COMPANY_ID,

                alertId: driverAlert._id,

                type: "license_expired"

            }).session(session)

        assert.equal(

            escalationNotifications,

            managementCount + 1

        )

        console.log(

            "[PASS] License alert escalated to critical"

        )


        // ==================== TEST 5: VEHICLE DOCUMENT EXPIRY ====================

        await Vehicle.updateOne({

            _id: VEHICLE_ID,

            companyId: COMPANY_ID

        }, {

            $set: {

                "documents.insurance.documentNumber":

                    "PHASE12-TEST-INSURANCE",

                "documents.insurance.expiryDate":

                    getDateOffset(-1)

            }

        }, { session })

        const vehicleResults = await evaluateVehicleExpiryService(

            COMPANY_ID,

            VEHICLE_ID,

            options

        )

        const insurance = vehicleResults.find(

            item => item.documentType === "insurance"

        )

        assert.ok(insurance)

        assert.equal(

            insurance.action,

            "opened"

        )

        const insuranceAlert = await Alert.findById(

            insurance.alertId

        ).session(session).lean()

        assert.equal(

            insuranceAlert.severity,

            "critical"

        )

        assert.equal(

            insuranceAlert.type,

            "vehicle_document_expired"

        )

        const insuranceNotifications =

            await Notification.countDocuments({

                companyId: COMPANY_ID,

                alertId: insuranceAlert._id

            }).session(session)

        assert.equal(

            insuranceNotifications,

            managementCount

        )

        console.log(

            "[PASS] Vehicle insurance expiry alert"

        )


        // ==================== TEST 6: RENEWAL RESOLUTION ====================

        await Driver.updateOne({

            _id: DRIVER_ID,

            companyId: COMPANY_ID

        }, {

            $set: {

                licenseExpiry: getDateOffset(100)

            }

        }, { session })

        const renewed = await evaluateDriverExpiryService(

            COMPANY_ID,

            DRIVER_ID,

            options

        )

        assert.equal(

            renewed.action,

            "resolved"

        )

        const resolved = await Alert.findById(

            driverAlert._id

        ).session(session).lean()

        assert.equal(

            resolved.status,

            "resolved"

        )

        await Vehicle.updateOne({

            _id: VEHICLE_ID,

            companyId: COMPANY_ID

        }, {

            $set: {

                "documents.insurance.expiryDate":

                    getDateOffset(100)

            }

        }, { session })

        const renewedVehicle = await evaluateVehicleExpiryService(

            COMPANY_ID,

            VEHICLE_ID,

            options

        )

        const renewedInsurance = renewedVehicle.find(

            item => item.documentType === "insurance"

        )

        assert.equal(

            renewedInsurance.action,

            "resolved"

        )

        console.log(

            "[PASS] Driver and vehicle renewal resolution"

        )


        // ==================== ROLLBACK ====================

        await session.abortTransaction()

        assert.equal(

            await Alert.exists({

                _id: {

                    $in: [

                        driverAlert._id,

                        insuranceAlert._id

                    ]

                }

            }),

            null

        )

        console.log(

            "[PASS] All test changes rolled back"

        )

        console.log("\n====================================")

        console.log("ALL PHASE 12.7 TESTS PASSED")

        console.log("====================================")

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