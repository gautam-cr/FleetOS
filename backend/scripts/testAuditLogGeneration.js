require("dotenv").config()

const mongoose = require("mongoose")

const assert = require("node:assert/strict")

const crypto = require("node:crypto")

const AuditLog = require("../models/auditLogModel")

const Company = require("../models/companyModel")

const User = require("../models/userModel")

const RefreshToken = require("../models/refreshTokenModel")

const {

    generateAccessToken

} = require("../utils/generateToken")

const BASE_URL =

    `http://localhost:${process.env.PORT || 5000}`

const COMPANY_A = "6b104797ecddcf8752e36ca4"

const ADMIN_A = "6b104797ecddcf8752e36ca5"

const suffix = crypto.randomUUID()

const companyEmail = `audit-company-${suffix}@example.test`

const adminEmail = `audit-admin-${suffix}@example.test`

const password = crypto.randomBytes(18).toString("hex")

const temporaryRequestIds = new Set()

let validatedDatabase = false

// ==================== WAIT FOR AUDIT PERSISTENCE ====================

const waitForAudit = async requestId => {

    for (let attempt = 0; attempt < 50; attempt++) {

        const records = await AuditLog.find({

            requestId

        }).lean()

        if (records.length) {

            assert.equal(records.length, 1)

            return records[0]
        }

        await new Promise(resolve => setTimeout(resolve, 100))
    }

    throw new Error(

        `Audit event not found for request ${requestId}`

    )
}

// ==================== HTTP REQUEST ====================

const request = async (

    method,

    path,

    {

        body,

        token,

        cookie,

        retainAudit = false

    } = {}

) => {

    const headers = {}

    if (body !== undefined) {

        headers["Content-Type"] = "application/json"
    }

    if (token) {

        headers.Authorization = `Bearer ${token}`
    }

    if (cookie) {

        headers.Cookie = cookie
    }

    const response = await fetch(

        `${BASE_URL}${path}`,

        {

            method,

            headers,

            ...(body !== undefined

                ? { body: JSON.stringify(body) }

                : {}),

            signal: AbortSignal.timeout(30000)

        }
    )

    const requestId = response.headers.get("x-request-id")

    assert.ok(requestId)

    if (!retainAudit) {

        temporaryRequestIds.add(requestId)
    }

    const contentType =

        response.headers.get("content-type") || ""

    const data = contentType.includes("application/json")

        ? await response.json()

        : await response.text()

    const audit = await waitForAudit(requestId)

    assert.equal(audit.statusCode, response.status)

    assert.equal(audit.requestId, requestId)

    return {

        status: response.status,

        data,

        headers: response.headers,

        audit

    }
}

// ==================== EXTRACT REFRESH COOKIE ====================

const getRefreshCookie = response => {

    const cookie = response.headers.getSetCookie().find(

        value => /^refreshToken=[^;]+;/.test(value)

    )

    assert.ok(cookie)

    return cookie.split(";")[0]
}

// ==================== VERIFY TENANT ACTOR ====================

const verifyTenantActor = (audit, companyId, userId) => {

    assert.equal(audit.scope, "tenant")

    assert.equal(audit.actorType, "user")

    assert.equal(String(audit.companyId), companyId)

    assert.equal(String(audit.actorCompanyId), companyId)

    assert.equal(String(audit.actorUserId), userId)

    assert.equal(audit.actorRole, "company_admin")
}

// ==================== RUN TESTS ====================

const run = async () => {

    if (process.env.NODE_ENV === "production") {

        throw new Error(

            "Do not execute fixture tests in production"

        )
    }

    await mongoose.connect(process.env.CONNECTION_STRING)

    assert.equal(

        mongoose.connection.name,

        "FleetOs",

        "Incorrect test database"

    )

    validatedDatabase = true

    // ==================== TEST 1: AUTHENTICATION EVENTS ====================

    const registration = await request(

        "POST",

        "/api/auth/register-company",

        {

            body: {

                companyName: `Audit Test ${suffix}`,

                companyEmail,

                companyPhone: "9000000000",

                address: "Temporary audit test",

                city: "Aluva",

                state: "Kerala",

                adminName: "Audit Test Administrator",

                adminEmail,

                adminPhone: "9000000001",

                password

            }
        }
    )

    assert.equal(registration.status, 201)

    assert.equal(registration.audit.action, "company.register")

    assert.equal(registration.audit.scope, "platform")

    assert.equal(registration.audit.actorType, "anonymous")

    const companyId = registration.data.company._id

    const adminId = registration.data.admin.id

    assert.equal(

        String(registration.audit.resourceId),

        companyId

    )

    const failedLogin = await request(

        "POST",

        "/api/auth/login",

        {

            body: {

                email: adminEmail,

                password: "wrong-password"

            }
        }
    )

    assert.equal(failedLogin.status, 401)

    assert.equal(failedLogin.audit.action, "auth.login")

    assert.equal(failedLogin.audit.outcome, "failure")

    assert.equal(

        failedLogin.audit.reasonCode,

        "invalid_credentials"

    )

    assert.equal(failedLogin.audit.scope, "platform")

    assert.equal(failedLogin.audit.actorUserId, null)

    const login = await request(

        "POST",

        "/api/auth/login",

        {

            body: {

                email: adminEmail,

                password

            }
        }
    )

    assert.equal(login.status, 200)

    assert.equal(login.audit.action, "auth.login")

    assert.equal(login.audit.outcome, "success")

    verifyTenantActor(login.audit, companyId, adminId)

    const accessToken = login.data.accessToken

    const refreshCookie = getRefreshCookie(login)

    const serializedAudit = JSON.stringify(login.audit)

    assert.ok(!serializedAudit.includes(password))

    assert.ok(!serializedAudit.includes(accessToken))

    assert.ok(!serializedAudit.includes(adminEmail))

    assert.ok(

        !serializedAudit.includes(

            refreshCookie.slice("refreshToken=".length)

        )

    )

    console.log(

        "[PASS] Registration, successful login, failed login and sensitive data exclusion"

    )

    // ==================== TEST 2: MUTATION AND RESOURCE AUDITING ====================

    const updatedCompany = await request(

        "PATCH",

        "/api/companies/me",

        {

            token: accessToken,

            body: {

                city: "Ernakulam"

            }
        }
    )

    assert.equal(updatedCompany.status, 200)

    assert.equal(

        updatedCompany.audit.action,

        "company.update"

    )

    assert.equal(

        updatedCompany.audit.resourceType,

        "company"

    )

    assert.equal(

        String(updatedCompany.audit.resourceId),

        companyId

    )

    verifyTenantActor(

        updatedCompany.audit,

        companyId,

        adminId

    )

    assert.equal(

        updatedCompany.audit.route,

        "/api/companies/me"

    )

    console.log(

        "[PASS] Company mutation, verified resource and tenant actor"

    )

    // ==================== TEST 3: REPORTING AND SECURITY ====================

    const companyAToken = generateAccessToken({

        _id: ADMIN_A,

        role: "company_admin",

        companyId: COMPANY_A

    })

    const report = await request(

        "GET",

        "/api/analytics/reports/overview?format=csv&scope=summary",

        {

            token: companyAToken,

            retainAudit: true

        }
    )

    assert.equal(report.status, 200)

    assert.equal(

        report.audit.action,

        "analytics.export_report"

    )

    assert.equal(report.audit.details.reportType, "overview")

    assert.equal(report.audit.details.reportFormat, "csv")

    verifyTenantActor(

        report.audit,

        COMPANY_A,

        ADMIN_A

    )

    const denied = await request(

        "GET",

        "/api/analytics/platform/overview",

        {

            token: companyAToken,

            retainAudit: true

        }
    )

    assert.equal(denied.status, 403)

    assert.equal(denied.audit.outcome, "denied")

    assert.equal(denied.audit.reasonCode, "access_denied")

    assert.equal(denied.audit.resourceId, null)

    verifyTenantActor(

        denied.audit,

        COMPANY_A,

        ADMIN_A

    )

    const injection = await request(

        "POST",

        "/api/auth/login",

        {

            body: {

                email: { $ne: null },

                password: "test"

            }

        }
    )

    assert.equal(injection.status, 400)

    assert.equal(injection.audit.reasonCode, "invalid_input")

    assert.equal(injection.audit.scope, "platform")

    assert.equal(injection.audit.actorType, "anonymous")

    console.log(

        "[PASS] CSV export auditing, unauthorized access and rejected request logging"

    )

    // ==================== TEST 4: REFRESH AND LOGOUT ====================

    const refreshed = await request(

        "POST",

        "/api/auth/refresh",

        {

            cookie: refreshCookie,

            body: {}

        }
    )

    assert.equal(refreshed.status, 200)

    assert.equal(refreshed.audit.action, "auth.refresh")

    verifyTenantActor(

        refreshed.audit,

        companyId,

        adminId

    )

    const newRefreshCookie = getRefreshCookie(refreshed)

    const logout = await request(

        "POST",

        "/api/auth/logout",

        {

            cookie: newRefreshCookie,

            body: {}

        }
    )

    assert.equal(logout.status, 200)

    assert.equal(logout.audit.action, "auth.logout")

    assert.equal(logout.audit.outcome, "success")

    verifyTenantActor(

        logout.audit,

        companyId,

        adminId

    )

    console.log(

        "[PASS] Refresh rotation and logout actor identification"

    )

    console.log(

        "\nAll 4 essential audit log generation tests passed."

    )
}

// ==================== CLEANUP ====================

const cleanup = async () => {

    if (!validatedDatabase) {

        return
    }

    const company = await Company.findOne({

        email: companyEmail

    })

    if (company) {

        const admin = await User.findOne({

            email: adminEmail,

            companyId: company._id

        })

        if (admin) {

            await RefreshToken.deleteMany({

                userId: admin._id

            })

            await User.deleteOne({

                _id: admin._id,

                email: adminEmail,

                companyId: company._id

            })
        }

        await Company.deleteOne({

            _id: company._id,

            email: companyEmail

        })
    }

    // Test-only audit cleanup. Remove exclusively
    // the audit events created by temporary test requests.

    if (temporaryRequestIds.size) {

        await AuditLog.collection.deleteMany({

            requestId: {

                $in: [...temporaryRequestIds]

            }

        })
    }

    console.log("Temporary audit test fixtures removed.")

    console.log(

        "Company A report and denial audit events retained."

    )
}

run()

    .catch(error => {

        console.error("[FAIL]", error.message)

        process.exitCode = 1

    })

    .finally(async () => {

        try {

            await cleanup()

        } catch (error) {

            console.error(

                "Audit test cleanup failed:",

                error.message

            )

            process.exitCode = 1

        } finally {

            await mongoose.disconnect()
        }
    })