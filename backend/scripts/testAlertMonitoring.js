require("dotenv").config()

const mongoose = require("mongoose")
const assert = require("node:assert/strict")
const crypto = require("node:crypto")

const connect = require("../config/db")

const Alert = require("../models/alertModel")
const Company = require("../models/companyModel")
const User = require("../models/userModel")
const Trip = require("../models/tripModel")
const Delivery = require("../models/deliveryModel")
const GPSLocation = require("../models/gpsLocationModel")

const {
    generateAccessToken
} = require("../utils/generateToken")

const {

    evaluateTripMonitoringService,

    evaluateDeliveryMonitoringService

} = require("../services/alertMonitoringServices")


const COMPANY_A = "6b104797ecddcf8752e36ca4"

const BASE_URL =
    `http://localhost:${process.env.PORT || 5000}/api/alerts`

const runId = crypto.randomUUID()

const fixtureIds = [

    new mongoose.Types.ObjectId(),

    new mongoose.Types.ObjectId()
]

let session = null

let cleanupAllowed = false


// ==================== HTTP REQUEST ====================

const request = async (path, token, expectedStatus) => {

    const response = await fetch(

        `${BASE_URL}${path}`,

        {

            headers: {

                Authorization: `Bearer ${token}`
            },

            signal: AbortSignal.timeout(10000)
        }
    )

    const raw = await response.text()

    assert.equal(response.status, expectedStatus, raw)

    return JSON.parse(raw)
}


// ==================== ACTIVE ALERT HELPER ====================

const findActiveAlert = async key => {

    return await Alert.findOne({

        companyId: COMPANY_A,

        deduplicationKey: key,

        status: {
            $in: ["open", "acknowledged"]
        }

    }).session(session)
}


// ==================== MAIN TEST ====================

const runTests = async () => {

    try {

        if (process.env.NODE_ENV === "production") {

            throw new Error("Do not run tests in production")
        }

        if (process.env.ALERT_MONITOR_ENABLED !== "false") {

            throw new Error(
                "Disable automated monitoring before running this test"
            )
        }

        if (
            !/^mongodb:\/\/(?:localhost|127\.0\.0\.1)(?::\d+)?\//i.test(
                process.env.CONNECTION_STRING || ""
            )
        ) {

            throw new Error(
                "A local MongoDB connection is required"
            )
        }

        await connect()

        assert.equal(
            mongoose.connection.name.toLowerCase(),
            "fleetos"
        )

        cleanupAllowed = true

        const admin = await User.findOne({

            companyId: COMPANY_A,

            role: "company_admin",

            isActive: true
        })

        assert.ok(admin, "Company Admin A not found")

        const otherAdmins = await User.find({

            companyId: {
                $ne: COMPANY_A
            },

            role: "company_admin",

            isActive: true
        })

        let adminB = null

        for (const candidate of otherAdmins) {

            if (await Company.exists({

                _id: candidate.companyId,

                isActive: true

            })) {

                adminB = candidate

                break
            }
        }

        assert.ok(adminB, "Second company admin not found")

        const tokenA = generateAccessToken(admin)

        const tokenB = generateAccessToken(adminB)

        const activeTrip = await Trip.findOne({

            companyId: COMPANY_A,

            status: "in_progress",

            isActive: true
        })

        assert.ok(
            activeTrip,
            "An in-progress Company A trip is required"
        )

        const pendingDelivery = await Delivery.findOne({

            companyId: COMPANY_A,

            status: {

                $in: [
                    "created",
                    "assigned",
                    "in_transit",
                    "arrived"
                ]
            }
        })

        assert.ok(
            pendingDelivery,
            "Pending delivery required"
        )

        const failedTrip = await Trip.findOne({

            companyId: COMPANY_A,

            status: "failed",

            failedAt: {
                $type: "date"
            }
        })

        assert.ok(failedTrip, "Failed trip required")


// ==================== TEST 1: ALERT FILTERING ====================

        await Alert.create([

            {

                _id: fixtureIds[0],

                companyId: COMPANY_A,

                type: "trip_failed",

                title: `Monitoring test ${runId}`,

                message: "Temporary filtering test",

                severity: "high",

                resourceType: "trip",

                resourceId: failedTrip._id,

                deduplicationKey: `test:${runId}:1`
            },

            {

                _id: fixtureIds[1],

                companyId: COMPANY_A,

                type: "trip_failed",

                title: `Monitoring test ${runId}`,

                message: "Temporary filtering test",

                severity: "low",

                resourceType: "trip",

                resourceId: failedTrip._id,

                deduplicationKey: `test:${runId}:2`
            }
        ])

        const query =
            `?status=open&severity=high&type=trip_failed&search=${runId}&page=1&limit=10`

        const filtered = await request(query, tokenA, 200)

        assert.equal(filtered.alerts.length, 1)

        assert.equal(

            filtered.alerts[0]._id,

            fixtureIds[0].toString()
        )

        await request(
            "?severity=invalid",
            tokenA,
            400
        )

        const otherCompany = await request(query, tokenB, 200)

        assert.equal(otherCompany.alerts.length, 0)

        console.log(
            "[PASS] Filtering, search, pagination and tenant isolation"
        )


// ==================== ROLLBACK TRANSACTION ====================

        session = await mongoose.startSession()

        session.startTransaction({

            readConcern: {
                level: "snapshot"
            },

            writeConcern: {
                w: "majority"
            }
        })

        const failureSince = new Date(0)


// ==================== TEST 2: GPS STALE ====================

        const latestGPS = await GPSLocation.findOne({

            companyId: COMPANY_A,

            tripId: activeTrip._id

        })

            .sort({
                recordedAt: -1
            })

            .session(session)

        const staleAsOf = new Date(

            Math.max(

                Date.now(),

                activeTrip.startedAt.getTime(),

                latestGPS
                    ? latestGPS.recordedAt.getTime()
                    : 0

            ) + 121000
        )

        const gpsOptions = {

            session,

            asOf: staleAsOf,

            failureSince
        }

        await evaluateTripMonitoringService(

            COMPANY_A,

            activeTrip._id,

            gpsOptions
        )

        const gpsKey =
            `monitor:gps_stale:trip:${activeTrip._id}`

        const staleAlert = await findActiveAlert(gpsKey)

        assert.ok(staleAlert)

        const repeatedGPS = await evaluateTripMonitoringService(

            COMPANY_A,

            activeTrip._id,

            gpsOptions
        )

        assert.equal(repeatedGPS.gpsAction, "existing")

        const sameAlert = await findActiveAlert(gpsKey)

        assert.equal(

            sameAlert._id.toString(),

            staleAlert._id.toString()
        )

        console.log(
            "[PASS] GPS stale detection and duplicate suppression"
        )


// ==================== TEST 3: GPS RECOVERY ====================

        await GPSLocation.create([{

            companyId: COMPANY_A,

            tripId: activeTrip._id,

            driverId: activeTrip.driverId,

            vehicleId: activeTrip.vehicleId,

            location: {

                type: "Point",

                coordinates: [
                    76.35,
                    10.1
                ]
            },

            accuracyMeters: 5,

            recordedAt: staleAsOf,

            receivedAt: staleAsOf,

            source: "manual"

        }], { session })

        const gpsRecovery = await evaluateTripMonitoringService(

            COMPANY_A,

            activeTrip._id,

            {

                session,

                failureSince,

                asOf: new Date(
                    staleAsOf.getTime() + 1000
                )
            }
        )

        assert.equal(gpsRecovery.gpsAction, "resolved")

        const recovered = await Alert.findById(

            staleAlert._id

        ).session(session)

        assert.equal(recovered.status, "resolved")

        assert.equal(recovered.resolvedBy, null)

        console.log("[PASS] Automatic GPS recovery")


// ==================== TEST 4: DELIVERY DELAY ====================

        const delayAsOf = new Date(

            Math.max(

                Date.now(),

                pendingDelivery.expectedDeliveryAt.getTime()

            ) + 1000
        )

        const delayOptions = {

            session,

            failureSince,

            asOf: delayAsOf
        }

        await evaluateDeliveryMonitoringService(

            COMPANY_A,

            pendingDelivery._id,

            delayOptions
        )

        const delayKey =
            `monitor:delivery_delayed:delivery:${pendingDelivery._id}`

        const delayedAlert = await findActiveAlert(delayKey)

        assert.ok(delayedAlert)

        const repeatedDelay =
            await evaluateDeliveryMonitoringService(

                COMPANY_A,

                pendingDelivery._id,

                delayOptions
            )

        assert.equal(repeatedDelay.delayAction, "existing")

        await Delivery.updateOne(

            {

                _id: pendingDelivery._id,

                companyId: COMPANY_A
            },

            {

                $set: {

                    expectedDeliveryAt: new Date(

                        delayAsOf.getTime() + 86400000
                    )
                }
            },

            { session }
        )

        const delayRecovery =
            await evaluateDeliveryMonitoringService(

                COMPANY_A,

                pendingDelivery._id,

                delayOptions
            )

        assert.equal(delayRecovery.delayAction, "resolved")

        const resolvedDelay = await Alert.findById(

            delayedAlert._id

        ).session(session)

        assert.equal(resolvedDelay.status, "resolved")

        console.log(
            "[PASS] Delivery delay, duplicate suppression and resolution"
        )


// ==================== TEST 5: FAILURE DEDUPLICATION ====================

        const failureOptions = {

            session,

            failureSince,

            asOf: new Date(

                Math.max(

                    Date.now(),

                    failedTrip.failedAt.getTime()

                ) + 1000
            )
        }

        await evaluateTripMonitoringService(

            COMPANY_A,

            failedTrip._id,

            failureOptions
        )

        const failureKey =
            `monitor:trip_failed:${failedTrip._id}:${failedTrip.failedAt.getTime()}`

        const failureAlert = await Alert.findOne({

            companyId: COMPANY_A,

            deduplicationKey: failureKey

        }).session(session)

        assert.ok(failureAlert)

        if (failureAlert.status !== "resolved") {

            if (!failureAlert.acknowledgedAt) {

                failureAlert.acknowledgedBy = admin._id

                failureAlert.acknowledgedAt = new Date()
            }

            failureAlert.status = "resolved"

            failureAlert.resolvedBy = admin._id

            failureAlert.resolvedAt = new Date()

            failureAlert.resolutionReason = "Test incident reviewed"

            await failureAlert.save({ session })
        }

        const repeatedFailure =
            await evaluateTripMonitoringService(

                COMPANY_A,

                failedTrip._id,

                failureOptions
            )

        assert.equal(
            repeatedFailure.failureAction,
            "existing"
        )

        const failureCount = await Alert.countDocuments({

            companyId: COMPANY_A,

            deduplicationKey: failureKey

        }).session(session)

        assert.equal(failureCount, 1)

        const finalFailure = await Alert.findById(

            failureAlert._id

        ).session(session)

        assert.equal(finalFailure.status, "resolved")

        console.log(
            "[PASS] Resolved failure alert does not reopen"
        )


// ==================== ROLLBACK ====================

        await session.abortTransaction()

        console.log("[PASS] Monitoring changes rolled back")

        console.log("\nAll 6 essential tests passed.")

    } catch (error) {

        console.error("\n[FAIL]", error.message)

        process.exitCode = 1

    } finally {

        try {

            if (session) {

                if (session.inTransaction()) {

                    await session.abortTransaction()
                }

                await session.endSession()
            }

            if (cleanupAllowed) {

                const result = await Alert.deleteMany({

                    companyId: COMPANY_A,

                    _id: {
                        $in: fixtureIds
                    }
                })

                console.log(

                    `Temporary filtering alerts removed: ${result.deletedCount}`
                )
            }

        } catch (error) {

            console.error("Cleanup failed:", error.message)

            process.exitCode = 1

        } finally {

            await mongoose.disconnect()
        }
    }
}

runTests()