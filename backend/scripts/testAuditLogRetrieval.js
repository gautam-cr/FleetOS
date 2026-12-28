require("dotenv").config()

const assert = require("node:assert/strict")
const mongoose = require("mongoose")

const { randomUUID } = require("node:crypto")

const AuditLog = require("../models/auditLogModel")
const User = require("../models/userModel")
const Company = require("../models/companyModel")

const {
    generateAccessToken
} = require("../utils/generateToken")


// ==================== CONFIGURATION ====================

const BASE_URL =
    `http://localhost:${process.env.PORT || 5000}`

const COMPANY_A_ID =
    "6b104797ecddcf8752e36ca4"

const ACTION =
    "system.audit_query_test"

const requestId = randomUUID()

const eventIds = Array.from(
    { length: 4 },
    () => randomUUID()
)

let createdCount = 0

let passed = 0


// ==================== HTTP HELPER ====================

const request = async (
    path,
    token,
    expectedStatus
) => {

    const headers = {

        Accept: "application/json"
    }

    if (token) {

        headers.Authorization =
            `Bearer ${token}`
    }

    const response = await fetch(

        `${BASE_URL}${path}`,

        {

            headers,

            signal: AbortSignal.timeout(20000)
        }
    )

    const body = await response.json()

    assert.equal(

        response.status,

        expectedStatus,

        `${path}: ${JSON.stringify(body)}`
    )

    return body
}


// ==================== TEST RESULT ====================

const pass = message => {

    passed++

    console.log(`[PASS] ${message}`)
}


// ==================== IST DATE ====================

const getYesterday = () => {

    const nowIST = new Date(

        Date.now() + 330 * 60 * 1000
    )

    nowIST.setUTCDate(
        nowIST.getUTCDate() - 1
    )

    return nowIST.toISOString().slice(0, 10)
}


// ==================== TEST EXECUTION ====================

const runTests = async () => {

    try {

        if (process.env.NODE_ENV === "production") {

            throw new Error(
                "Run this script only against your local development database"
            )
        }

        await mongoose.connect(
            process.env.CONNECTION_STRING
        )

        console.log("Database connected")

        assert.equal(
            mongoose.connection.name,
            "FleetOs",
            "Unexpected database"
        )

        await AuditLog.init()

        const companyA = await Company.findOne({

            _id: COMPANY_A_ID,

            isActive: true
        }).lean()

        const companyB = await Company.findOne({

            _id: {
                $ne: COMPANY_A_ID
            }

        }).lean()

        const admin = await User.findOne({

            companyId: COMPANY_A_ID,

            role: "company_admin",

            isActive: true
        }).lean()

        const dispatcher = await User.findOne({

            companyId: COMPANY_A_ID,

            role: "dispatcher",

            isActive: true
        }).lean()

        const superAdmin = await User.findOne({

            role: "super_admin",

            companyId: null,

            isActive: true
        }).lean()

        assert.ok(companyA, "Active Company A required")
        assert.ok(companyB, "Another company required")
        assert.ok(admin, "Active Company Admin required")
        assert.ok(dispatcher, "Active Dispatcher required")
        assert.ok(superAdmin, "Active Super Admin required")

        const adminToken =
            generateAccessToken(admin)

        const dispatcherToken =
            generateAccessToken(dispatcher)

        const superAdminToken =
            generateAccessToken(superAdmin)

        const date = getYesterday()

        const baseTime = new Date(
            `${date}T12:00:00+05:30`
        )

        const common = {

            action: ACTION,

            outcome: "success",

            source: "script",

            requestId
        }


        // ==================== TEMPORARY FIXTURES ====================

        const logA = await AuditLog.create({

            ...common,

            eventId: eventIds[0],

            scope: "tenant",

            companyId: companyA._id,

            actorType: "user",

            actorUserId: admin._id,

            actorRole: "company_admin",

            actorCompanyId: companyA._id,

            resourceType: "company",

            resourceId: companyA._id,

            clientIpHash: "a".repeat(64),

            createdAt: baseTime
        })

        createdCount++

        const superLogA = await AuditLog.create({

            ...common,

            eventId: eventIds[1],

            scope: "tenant",

            companyId: companyA._id,

            actorType: "user",

            actorUserId: superAdmin._id,

            actorRole: "super_admin",

            actorCompanyId: null,

            resourceType: "company",

            resourceId: companyA._id,

            createdAt: new Date(
                baseTime.getTime() + 60000
            )
        })

        createdCount++

        const logB = await AuditLog.create({

            ...common,

            eventId: eventIds[2],

            scope: "tenant",

            companyId: companyB._id,

            actorType: "system",

            resourceType: "company",

            resourceId: companyB._id,

            createdAt: new Date(
                baseTime.getTime() + 120000
            )
        })

        createdCount++

        const platformLog = await AuditLog.create({

            ...common,

            eventId: eventIds[3],

            scope: "platform",

            companyId: null,

            actorType: "system",

            createdAt: new Date(
                baseTime.getTime() + 180000
            )
        })

        createdCount++


        // ==================== TEST 1 ====================
        // Company history, pagination and isolation

        const companyResult = await request(

            `/api/audit-logs?requestId=${requestId}&limit=1`,

            adminToken,

            200
        )

        assert.equal(
            companyResult.pagination.totalAuditLogs,
            2
        )

        assert.equal(companyResult.count, 1)

        assert.equal(
            companyResult.pagination.hasNextPage,
            true
        )

        assert.equal(
            companyResult.auditLogs[0]._id,
            String(superLogA._id)
        )

        assert.equal(
            companyResult.auditLogs[0].actorUserId,
            null
        )

        const secondPage = await request(

            `/api/audit-logs?requestId=${requestId}&limit=1&page=2`,

            adminToken,

            200
        )

        assert.equal(
            secondPage.auditLogs[0]._id,
            String(logA._id)
        )

        assert.equal(
            secondPage.auditLogs[0].companyId,
            COMPANY_A_ID
        )

        assert.equal(

            Object.hasOwn(
                secondPage.auditLogs[0],
                "clientIpHash"
            ),

            false
        )

        const detail = await request(

            `/api/audit-logs/${logA._id}`,

            adminToken,

            200
        )

        assert.equal(
            detail.auditLog._id,
            String(logA._id)
        )

        assert.equal(
            Object.hasOwn(
                detail.auditLog,
                "clientIpHash"
            ),
            false
        )

        await request(

            `/api/audit-logs/${logB._id}`,

            adminToken,

            404
        )

        await request(

            `/api/audit-logs/${platformLog._id}`,

            adminToken,

            404
        )

        pass(
            "Company history, pagination, data protection and tenant isolation"
        )


        // ==================== TEST 2 ====================
        // Super Admin platform access

        const platformResult = await request(

            `/api/audit-logs/platform?requestId=${requestId}`,

            superAdminToken,

            200
        )

        assert.equal(
            platformResult.pagination.totalAuditLogs,
            4
        )

        const tenantResult = await request(

            `/api/audit-logs/platform?requestId=${requestId}&companyId=${companyB._id}`,

            superAdminToken,

            200
        )

        assert.equal(tenantResult.count, 1)

        assert.equal(
            tenantResult.auditLogs[0]._id,
            String(logB._id)
        )

        const globalResult = await request(

            `/api/audit-logs/platform?requestId=${requestId}&scope=platform`,

            superAdminToken,

            200
        )

        assert.equal(globalResult.count, 1)

        assert.equal(
            globalResult.auditLogs[0]._id,
            String(platformLog._id)
        )

        const superDetail = await request(

            `/api/audit-logs/platform/${superLogA._id}`,

            superAdminToken,

            200
        )

        assert.equal(
            superDetail.auditLog.actorUserId,
            String(superAdmin._id)
        )

        assert.ok(

            platformResult.auditLogs.every(log =>
                !Object.hasOwn(log, "clientIpHash")
            )
        )

        pass(
            "Super Admin history, scope filtering and privacy"
        )


        // ==================== TEST 3 ====================
        // Authentication and RBAC

        await request(

            "/api/audit-logs",

            null,

            401
        )

        await request(

            "/api/audit-logs",

            dispatcherToken,

            403
        )

        await request(

            "/api/audit-logs/platform",

            adminToken,

            403
        )

        await request(

            "/api/audit-logs",

            superAdminToken,

            403
        )

        await request(

            `/api/audit-logs?companyId=${companyB._id}`,

            adminToken,

            400
        )

        const privateActor = await request(

            `/api/audit-logs?requestId=${requestId}&actorUserId=${superAdmin._id}`,

            adminToken,

            200
        )

        assert.equal(privateActor.count, 0)

        pass(
            "Authentication, RBAC and tenant override protection"
        )


        // ==================== TEST 4 ====================
        // Filtering and validation

        const params = new URLSearchParams({

            requestId,

            action: ACTION,

            outcome: "success",

            actorRole: "company_admin",

            resourceType: "company",

            resourceId: COMPANY_A_ID,

            from: date,

            to: date,

            sort: "oldest"
        })

        const filtered = await request(

            `/api/audit-logs?${params.toString()}`,

            adminToken,

            200
        )

        assert.equal(filtered.count, 1)

        assert.equal(
            filtered.auditLogs[0]._id,
            String(logA._id)
        )

        assert.equal(
            filtered.period.timeZone,
            "Asia/Kolkata"
        )

        const correlated = await request(

            `/api/audit-logs?eventId=${eventIds[0]}`,

            adminToken,

            200
        )

        assert.equal(correlated.count, 1)

        await request(

            "/api/audit-logs?limit=101",

            adminToken,

            400
        )

        await request(

            "/api/audit-logs?from=2026-02-30&to=2026-03-01",

            adminToken,

            400
        )

        await request(

            "/api/audit-logs?resourceType=vehicle",

            adminToken,

            400
        )

        await request(

            "/api/audit-logs/invalid-id",

            adminToken,

            400
        )

        pass(
            "Date, action, resource and event filtering with input validation"
        )

    } catch (error) {

        console.error(
            "\n[FAIL]",
            error.message
        )

        process.exitCode = 1

    } finally {

        try {

            if (
                mongoose.connection.readyState === 1 &&
                mongoose.connection.name === "FleetOs"
            ) {

                // Only remove the temporary fixtures
                // generated by this script.
                // Never delete genuine audit history.

                const cleanup =
                    await AuditLog.collection.deleteMany({

                        eventId: {
                            $in: eventIds
                        },

                        action: ACTION,

                        source: "script"
                    })

                console.log(

                    "\nTemporary audit records removed:",

                    cleanup.deletedCount
                )

                assert.equal(

                    cleanup.deletedCount,

                    createdCount,

                    "Temporary fixture cleanup mismatch"
                )
            }

        } catch (error) {

            console.error(
                "Cleanup failed:",
                error.message
            )

            process.exitCode = 1

        } finally {

            await mongoose.disconnect()
        }
    }

    if (!process.exitCode && passed === 4) {

        console.log(
            "\nAll 4 Phase 14.7 essential tests passed"
        )

    } else {

        console.log(
            `\n${passed}/4 essential tests passed`
        )

        process.exitCode = 1
    }
}

runTests()