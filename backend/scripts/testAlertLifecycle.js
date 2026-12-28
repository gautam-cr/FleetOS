require("dotenv").config()

const mongoose = require("mongoose")

const assert = require("node:assert/strict")

const crypto = require("node:crypto")

const connect = require("../config/db")

const Alert = require("../models/alertModel")

const User = require("../models/userModel")

const Company = require("../models/companyModel")

const Driver = require("../models/driverModel")

const Trip = require("../models/tripModel")

const {
    generateAccessToken
} = require("../utils/generateToken")


// ==================== TEST CONFIGURATION ====================

const COMPANY_A = "6b104797ecddcf8752e36ca4"

const DRIVER_A = "6b2cca2894e626ecd55f8d75"

const PORT = process.env.PORT || 5000

const BASE_URL = `http://localhost:${PORT}/api/alerts`

const runId = crypto.randomUUID()

const failureAlertId = new mongoose.Types.ObjectId()

const expiryAlertId = new mongoose.Types.ObjectId()

let cleanupAllowed = false


// ==================== HTTP HELPER ====================

const request = async (
    method,
    path,
    token,
    expectedStatus,
    body
) => {

    const headers = {}

    if (token) {

        headers.Authorization = `Bearer ${token}`
    }

    const options = {

        method,

        headers,

        signal: AbortSignal.timeout(10000)
    }

    if (body !== undefined) {

        headers["Content-Type"] = "application/json"

        options.body = JSON.stringify(body)
    }

    const response = await fetch(

        `${BASE_URL}${path}`,

        options
    )

    const raw = await response.text()

    assert.equal(

        response.status,

        expectedStatus,

        `${method} ${path}: ${raw}`
    )

    return JSON.parse(raw)
}


// ==================== MAIN TEST ====================

const runTests = async () => {

    try {

        if (process.env.NODE_ENV === "production") {

            throw new Error(
                "Do not run this script in production"
            )
        }

        if (
            !/^mongodb:\/\/(?:localhost|127\.0\.0\.1)(?::\d+)?\//i.test(
                process.env.CONNECTION_STRING || ""
            )
        ) {

            throw new Error(
                "This test requires a local MongoDB connection"
            )
        }

        await connect()

        assert.equal(
            mongoose.connection.name.toLowerCase(),
            "fleetos",
            "Unexpected test database"
        )

        cleanupAllowed = true

        console.log("\nPreparing test data...\n")


// ==================== FIND TEST ACCOUNTS ====================

        const adminA = await User.findOne({

            companyId: COMPANY_A,

            role: "company_admin",

            isActive: true
        })

        const dispatcher = await User.findOne({

            companyId: COMPANY_A,

            role: "dispatcher",

            isActive: true
        })

        const driverProfile = await Driver.findOne({

            _id: DRIVER_A,

            companyId: COMPANY_A
        })

        assert.ok(driverProfile, "Driver A not found")

        const driver = await User.findOne({

            _id: driverProfile.userId,

            companyId: COMPANY_A,

            role: "driver",

            isActive: true
        })

        const otherAdmins = await User.find({

            companyId: {
                $ne: COMPANY_A
            },

            role: "company_admin",

            isActive: true
        })

        let adminB = null

        for (const candidate of otherAdmins) {

            const company = await Company.exists({

                _id: candidate.companyId,

                isActive: true
            })

            if (company) {

                adminB = candidate

                break
            }
        }

        assert.ok(adminA, "Company Admin A not found")

        assert.ok(adminB, "Company Admin B not found")

        assert.ok(dispatcher, "Dispatcher not found")

        assert.ok(driver, "Driver account not found")

        const failedTrip = await Trip.findOne({

            companyId: COMPANY_A,

            status: "failed"
        })

        assert.ok(failedTrip, "Failed trip not found")

        const adminToken = generateAccessToken(adminA)

        const dispatcherToken = generateAccessToken(dispatcher)

        const driverToken = generateAccessToken(driver)

        const otherCompanyToken = generateAccessToken(adminB)


// ==================== CREATE TEMPORARY ALERTS ====================

        await Alert.create({

            _id: failureAlertId,

            companyId: COMPANY_A,

            type: "trip_failed",

            title: "Phase 12.8 test failure alert",

            message: "Temporary alert lifecycle test",

            severity: "high",

            status: "open",

            resourceType: "trip",

            resourceId: failedTrip._id,

            deduplicationKey: `test:${runId}:failure`
        })

        await Alert.create({

            _id: expiryAlertId,

            companyId: COMPANY_A,

            type: "license_expiring",

            title: "Phase 12.8 test expiry alert",

            message: "Temporary automatic resolution test",

            severity: "high",

            status: "open",

            resourceType: "driver",

            resourceId: driverProfile._id,

            deduplicationKey: `test:${runId}:expiry`
        })


// ==================== TEST 1: RETRIEVAL ====================

        const list = await request(
            "GET",
            "?limit=100",
            adminToken,
            200
        )

        assert.ok(

            list.alerts.some(
                alert => alert._id === failureAlertId.toString()
            )
        )

        const individual = await request(
            "GET",
            `/${failureAlertId}`,
            adminToken,
            200
        )

        assert.equal(individual.alert.status, "open")

        console.log("[PASS] Alert listing and retrieval")


// ==================== TEST 2: SECURITY ====================

        await request(
            "GET",
            "",
            null,
            401
        )

        await request(
            "GET",
            "",
            driverToken,
            403
        )

        await request(
            "GET",
            `/${failureAlertId}`,
            otherCompanyToken,
            404
        )

        await request(
            "PATCH",
            `/${failureAlertId}/acknowledge`,
            otherCompanyToken,
            404
        )

        await request(
            "PATCH",
            `/${failureAlertId}/resolve`,
            otherCompanyToken,
            404,
            {
                resolutionReason: "Unauthorized access test"
            }
        )

        console.log("[PASS] Authentication, RBAC and tenant isolation")


// ==================== TEST 3: INVALID RESOLUTION ====================

        await request(
            "PATCH",
            `/${failureAlertId}/resolve`,
            adminToken,
            400,
            {
                resolutionReason: ""
            }
        )

        await request(
            "PATCH",
            `/${failureAlertId}/resolve`,
            adminToken,
            409,
            {
                resolutionReason: "Attempt before acknowledgment"
            }
        )

        console.log("[PASS] Invalid resolution rejected")


// ==================== TEST 4: ACKNOWLEDGMENT ====================

        const acknowledged = await request(

            "PATCH",

            `/${failureAlertId}/acknowledge`,

            dispatcherToken,

            200
        )

        assert.equal(
            acknowledged.alert.status,
            "acknowledged"
        )

        assert.equal(
            acknowledged.changed,
            true
        )

        assert.equal(
            acknowledged.alert.acknowledgedBy,
            dispatcher._id.toString()
        )

        assert.ok(acknowledged.alert.acknowledgedAt)

        const originalAcknowledgedAt =
            acknowledged.alert.acknowledgedAt

        const repeatedAcknowledgment = await request(

            "PATCH",

            `/${failureAlertId}/acknowledge`,

            adminToken,

            200
        )

        assert.equal(
            repeatedAcknowledgment.changed,
            false
        )

        assert.equal(

            repeatedAcknowledgment.alert.acknowledgedAt,

            originalAcknowledgedAt
        )

        assert.equal(

            repeatedAcknowledgment.alert.acknowledgedBy,

            dispatcher._id.toString()
        )

        console.log("[PASS] Acknowledgment and duplicate suppression")


// ==================== TEST 5: RESOLUTION ====================

        const reason = "Failure incident reviewed"

        const resolved = await request(

            "PATCH",

            `/${failureAlertId}/resolve`,

            adminToken,

            200,

            {
                resolutionReason: reason
            }
        )

        assert.equal(
            resolved.alert.status,
            "resolved"
        )

        assert.equal(resolved.changed, true)

        assert.equal(

            resolved.alert.resolvedBy,

            adminA._id.toString()
        )

        assert.equal(
            resolved.alert.resolutionReason,
            reason
        )

        assert.ok(resolved.alert.resolvedAt)

        const repeatedResolution = await request(

            "PATCH",

            `/${failureAlertId}/resolve`,

            dispatcherToken,

            200,

            {
                resolutionReason: "Attempt to overwrite original reason"
            }
        )

        assert.equal(repeatedResolution.changed, false)

        assert.equal(
            repeatedResolution.alert.resolutionReason,
            reason
        )

        assert.equal(

            repeatedResolution.alert.resolvedAt,

            resolved.alert.resolvedAt
        )

        assert.equal(

            repeatedResolution.alert.resolvedBy,

            adminA._id.toString()
        )

        await request(

            "PATCH",

            `/${failureAlertId}/acknowledge`,

            adminToken,

            409
        )

        console.log("[PASS] Resolution and immutable audit information")


// ==================== TEST 6: AUTOMATIC ALERT PROTECTION ====================

        await request(

            "PATCH",

            `/${expiryAlertId}/acknowledge`,

            adminToken,

            200
        )

        await request(

            "PATCH",

            `/${expiryAlertId}/resolve`,

            adminToken,

            409,

            {
                resolutionReason: "Attempt to dismiss active expiry"
            }
        )

        const protectedAlert = await Alert.findById(
            expiryAlertId
        )

        assert.equal(
            protectedAlert.status,
            "acknowledged"
        )

        assert.equal(
            protectedAlert.resolvedAt,
            null
        )

        console.log("[PASS] Automatic alert resolution protection")

        console.log("\nAll 6 essential tests passed.")

    } catch (error) {

        console.error("\n[FAIL]", error.message)

        process.exitCode = 1

    } finally {

        try {

            if (cleanupAllowed) {

                const result = await Alert.deleteMany({

                    companyId: COMPANY_A,

                    _id: {
                        $in: [
                            failureAlertId,
                            expiryAlertId
                        ]
                    }
                })

                console.log(

                    `Temporary alerts removed: ${result.deletedCount}`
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