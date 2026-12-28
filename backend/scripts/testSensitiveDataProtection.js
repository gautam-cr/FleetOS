require("dotenv").config()

const assert = require("node:assert/strict")
const mongoose = require("mongoose")
const express = require("express")
const bcrypt = require("bcrypt")

const {
    randomUUID,
    randomBytes
} = require("node:crypto")

const User = require("../models/userModel")
const Company = require("../models/companyModel")
const RefreshToken = require("../models/refreshTokenModel")

const {
    generateAccessToken,
    hashToken
} = require("../utils/generateToken")

const {
    isSensitiveField,
    sanitizeResponse
} = require("../utils/sensitiveDataUtils")

const sensitiveDataProtection =
    require("../middleware/sensitiveDataProtection")


// ==================== CONFIGURATION ====================

const BASE_URL =
    `http://localhost:${process.env.PORT || 5000}`

const COMPANY_A_ID =
    "6b104797ecddcf8752e36ca4"

const fixtureId = new mongoose.Types.ObjectId()

const email =
    `sensitive-test-${randomUUID()}@fleetos.example`

const password =
    randomBytes(24).toString("hex")

let passed = 0


// ==================== HELPER FUNCTIONS ====================

const pass = message => {

    passed++

    console.log(`[PASS] ${message}`)
}


const assertNoSecrets = (
    value,
    allowAccessToken = false,
    depth = 0
) => {

    if (!value || typeof value !== "object") {

        return
    }

    for (const [key, child] of Object.entries(value)) {

        if (isSensitiveField(key)) {

            const permitted =

                allowAccessToken &&

                depth === 0 &&

                key === "accessToken"

            assert.ok(
                permitted,
                `Sensitive response field detected: ${key}`
            )
        }

        assertNoSecrets(
            child,
            allowAccessToken,
            depth + 1
        )
    }
}


const request = async (
    path,
    options = {},
    expectedStatus = 200
) => {

    const headers = {

        Accept: "application/json"
    }

    if (options.token) {

        headers.Authorization =
            `Bearer ${options.token}`
    }

    if (options.cookie) {

        headers.Cookie = options.cookie
    }

    if (options.body !== undefined) {

        headers["Content-Type"] =
            "application/json"
    }

    const response = await fetch(

        `${BASE_URL}${path}`,

        {

            method: options.method || "GET",

            headers,

            body: options.body !== undefined
                ? JSON.stringify(options.body)
                : undefined,

            signal: AbortSignal.timeout(20000)
        }
    )

    assert.equal(

        response.status,

        expectedStatus,

        `Unexpected status for ${path}`
    )

    return {

        response,

        body: await response.json()
    }
}


const getRefreshCookie = response => {

    const cookies =
        response.headers.getSetCookie()

    const cookie = cookies.find(value =>

        /^refreshToken=[^;]+;/.test(value)
    )

    assert.ok(
        cookie,
        "Refresh cookie missing"
    )

    assert.ok(
        /;\s*HttpOnly\b/i.test(cookie),
        "HttpOnly cookie required"
    )

    assert.ok(
        /;\s*SameSite=Strict\b/i.test(cookie),
        "SameSite Strict required"
    )

    assert.ok(
        /;\s*Path=\/api\/auth(?:;|$)/i.test(cookie),
        "Unexpected refresh cookie path"
    )

    return cookie.split(";")[0]
}


// ==================== TEST MIDDLEWARE ====================

const testMiddleware = async () => {

    const app = express()

    const authRouter = express.Router()

    const fakeAccessToken = "aaa.bbb.ccc"

    const payload = {

        success: true,

        accessToken: fakeAccessToken,

        refreshToken: "test-secret",

        data: {

            name: "Test Driver",

            password_hash: "test-hash",

            clientIpHash: "test-ip-hash",

            accessToken: "nested-secret",

            location: {

                latitude: 10.1,

                longitude: 76.35
            }
        }
    }

    app.use(
        "/api",
        sensitiveDataProtection
    )

    authRouter.post("/login", (req, res) => {

        res.status(200).json(payload)
    })

    authRouter.post("/refresh", (req, res) => {

        res.status(401).json({

            ...payload,

            success: false
        })
    })

    app.use("/api/auth", authRouter)

    app.get("/api/test", (req, res) => {

        res.json(payload)
    })

    const server = await new Promise(
        (resolve, reject) => {

            const instance = app.listen(

                0,

                "127.0.0.1",

                () => resolve(instance)
            )

            instance.once("error", reject)
        }
    )

    try {

        const url =
            `http://127.0.0.1:${server.address().port}`

        const ordinary = await fetch(
            `${url}/api/test`
        )

        assert.equal(ordinary.status, 200)

        const ordinaryBody =
            await ordinary.json()

        assert.deepEqual(

            ordinaryBody,

            {

                success: true,

                data: {

                    name: "Test Driver",

                    location: {

                        latitude: 10.1,

                        longitude: 76.35
                    }
                }
            }
        )

        const login = await fetch(

            `${url}/api/auth/login`,

            { method: "POST" }
        )

        assert.equal(login.status, 200)

        const loginBody = await login.json()

        assert.equal(
            loginBody.accessToken,
            fakeAccessToken
        )

        assertNoSecrets(loginBody, true)

        const rejected = await fetch(

            `${url}/api/auth/refresh`,

            { method: "POST" }
        )

        assert.equal(rejected.status, 401)

        assertNoSecrets(
            await rejected.json()
        )

        // Verify original data was not modified.

        assert.ok(
            Object.hasOwn(payload, "refreshToken")
        )

        assert.ok(
            Object.hasOwn(
                payload.data,
                "password_hash"
            )
        )

        // Verify other secret naming variations.

        const sanitized = sanitizeResponse({

            items: [

                {

                    REFRESH_TOKEN_SECRET: "secret",

                    api_key: "secret",

                    connectionString: "secret",

                    errorStack: "secret",

                    status: "available"
                }
            ]
        })

        assert.deepEqual(

            sanitized,

            {

                items: [

                    {
                        status: "available"
                    }
                ]
            }
        )

    } finally {

        await new Promise(resolve =>

            server.close(resolve)
        )
    }
}


// ==================== RUN TESTS ====================

const runTests = async () => {

    try {

        const uri =
            process.env.CONNECTION_STRING || ""

        if (

            process.env.NODE_ENV === "production" ||

            !/^mongodb:\/\/(?:localhost|127\.0\.0\.1|\[::1\])(?::\d+)?(?:\/|\?|$)/i
                .test(uri)
        ) {

            throw new Error(
                "Tests require a local development MongoDB database"
            )
        }

        await mongoose.connect(uri)

        assert.equal(
            mongoose.connection.name,
            "FleetOs"
        )

        console.log("Database connected")

        const company = await Company.findOne({

            _id: COMPANY_A_ID,

            isActive: true
        })

        const admin = await User.findOne({

            companyId: COMPANY_A_ID,

            role: "company_admin",

            isActive: true
        })

        assert.ok(company, "Active Company A required")
        assert.ok(admin, "Active Company Admin required")

        const hashedPassword =
            await bcrypt.hash(password, 12)

        // Create one temporary customer.

        const fixture = await User.create({

            _id: fixtureId,

            name: "Sensitive Data Test",

            email,

            password: hashedPassword,

            phone: "9000000099",

            role: "customer",

            companyId: COMPANY_A_ID,

            isActive: true
        })


        // ==================== TEST 1 ====================
        // Password exclusion and serialization

        assert.ok(
            fixture.password === hashedPassword
        )

        assertNoSecrets(fixture.toJSON())

        assertNoSecrets(fixture.toObject())

        const defaultUser = await User.findById(
            fixtureId
        ).lean()

        assert.ok(
            !Object.hasOwn(defaultUser, "password")
        )

        const selectedUser = await User.findById(

            fixtureId

        ).select("+password")

        assert.ok(
            selectedUser.password === hashedPassword
        )

        assert.ok(

            await bcrypt.compare(
                password,
                selectedUser.password
            )
        )

        assertNoSecrets(
            selectedUser.toJSON()
        )

        assertNoSecrets(
            selectedUser.toObject()
        )

        pass(
            "Password query exclusion and safe model serialization"
        )


        // ==================== TEST 2 ====================
        // Response protection

        await testMiddleware()

        pass(
            "Nested JSON protection and narrow access token exception"
        )


        // ==================== TEST 3 ====================
        // Authentication compatibility

        const login = await request(

            "/api/auth/login",

            {

                method: "POST",

                body: {

                    email,

                    password
                }
            }
        )

        assert.ok(
            typeof login.body.accessToken === "string"
        )

        assertNoSecrets(
            login.body,
            true
        )

        const oldCookie =
            getRefreshCookie(login.response)

        const oldRefreshToken =
            decodeURIComponent(
                oldCookie.slice("refreshToken=".length)
            )

        const stored = await RefreshToken.findOne({

            userId: fixtureId,

            token: hashToken(oldRefreshToken),

            isRevoked: false
        })

        assert.ok(stored)

        assert.ok(
            stored.token === undefined
        )

        const selectedToken = await RefreshToken.findOne({

            userId: fixtureId,

            token: hashToken(oldRefreshToken)

        }).select("+token")

        assert.ok(

            selectedToken.token ===
            hashToken(oldRefreshToken)
        )

        assertNoSecrets(
            selectedToken.toJSON()
        )

        assertNoSecrets(
            selectedToken.toObject()
        )

        const me = await request(

            "/api/auth/me",

            {

                token: login.body.accessToken
            }
        )

        assert.equal(
            String(me.body.user._id),
            String(fixtureId)
        )

        assertNoSecrets(me.body)

        const refresh = await request(

            "/api/auth/refresh",

            {

                method: "POST",

                cookie: oldCookie
            }
        )

        assert.ok(
            typeof refresh.body.accessToken === "string"
        )

        assertNoSecrets(
            refresh.body,
            true
        )

        const newCookie =
            getRefreshCookie(refresh.response)

        assert.ok(
            newCookie !== oldCookie,
            "Refresh token was not rotated"
        )

        const logout = await request(

            "/api/auth/logout",

            {

                method: "POST",

                cookie: newCookie
            }
        )

        assertNoSecrets(logout.body)

        const revoked = await request(

            "/api/auth/refresh",

            {

                method: "POST",

                cookie: newCookie
            },

            401
        )

        assertNoSecrets(revoked.body)

        pass(
            "Login, refresh, logout and stored refresh token protection"
        )


        // ==================== TEST 4 ====================
        // Existing API compatibility

        const adminToken =
            generateAccessToken(admin)

        const employee = await request(

            `/api/users/${fixtureId}`,

            { token: adminToken }
        )

        assert.equal(

            String(employee.body.user._id),

            String(fixtureId)
        )

        assertNoSecrets(employee.body)

        const logs = await request(

            "/api/audit-logs?limit=5",

            { token: adminToken }
        )

        assert.ok(
            Array.isArray(logs.body.auditLogs)
        )

        assertNoSecrets(logs.body)

        const csv = await fetch(

            `${BASE_URL}/api/analytics/reports/deliveries?format=csv`,

            {

                headers: {

                    Authorization:
                        `Bearer ${adminToken}`
                },

                signal: AbortSignal.timeout(20000)
            }
        )

        assert.equal(csv.status, 200)

        assert.ok(

            csv.headers.get("content-type")
                ?.includes("text/csv")
        )

        const csvContent = await csv.text()

        assert.ok(
            csvContent.length > 0
        )

        pass(
            "Employee, audit history and CSV export compatibility"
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

                await RefreshToken.deleteMany({

                    userId: fixtureId
                })

                await User.deleteOne({

                    _id: fixtureId,

                    email
                })

                console.log(
                    "Temporary user and refresh tokens removed"
                )
            }

        } catch (error) {

            console.error(
                "Cleanup failed:",
                error.name
            )

            process.exitCode = 1

        } finally {

            await mongoose.disconnect()
        }
    }

    if (!process.exitCode && passed === 4) {

        console.log(
            "\nAll 4 Phase 14.8 essential tests passed"
        )

    } else {

        console.log(
            `\n${passed}/4 essential tests passed`
        )

        process.exitCode = 1
    }
}

runTests()