require("dotenv").config()

const express = require("express")

const assert = require("node:assert/strict")

const { randomUUID } = require("node:crypto")

const {

    createRateLimiters

} = require("../middleware/rateLimitMiddleware")

const {

    generateAccessToken

} = require("../utils/generateToken")

const errorHandler = require("../middleware/errorHandler")

const createError = require("../utils/createError")

const LIVE_URL =
    `http://localhost:${process.env.PORT || 5000}`

// ==================== TEST REQUEST HELPER ====================

const request = async (baseUrl, path, options = {}) => {

    const response = await fetch(

        `${baseUrl}${path}`,

        {

            ...options,

            signal: AbortSignal.timeout(10000)

        }
    )

    const body = await response.json()

    return {

        status: response.status,

        headers: response.headers,

        body

    }
}

const post = (

    baseUrl,

    path,

    body = {},

    headers = {}

) => {

    return request(baseUrl, path, {

        method: "POST",

        headers: {

            "Content-Type": "application/json",

            ...headers

        },

        body: JSON.stringify(body)

    })
}

// ==================== VERIFY BLOCKED RESPONSE ====================

const verifyBlocked = result => {

    assert.equal(result.status, 429)

    assert.equal(result.body.success, false)

    assert.equal(result.body.errorStack, undefined)

    assert.ok(result.body.requestId)

    const retryAfter = Number(
        result.headers.get("retry-after")
    )

    assert.ok(retryAfter > 0)
}

// ==================== TEST SERVER ====================

const createTestApp = () => {

    const app = express()

    app.set("trust proxy", false)

    app.use(express.json())

    app.use((req, res, next) => {

        req.requestId = randomUUID()

        next()
    })

    const limiters = createRateLimiters({

        api: 2,

        loginIp: 4,

        loginAccount: 2,

        registration: 2,

        refresh: 2,

        gps: 2

    })

    const success = (req, res) => {

        res.json({ success: true })
    }

    app.get(

        "/global",

        limiters.apiLimiter,

        success

    )

    app.post(

        "/login",

        limiters.loginIpLimiter,

        limiters.loginAccountLimiter,

        (req, res, next) => {

            if (req.body.password === "fixture-success") {

                return success(req, res)
            }

            next(
                createError("Invalid credentials", 401)
            )
        }
    )

    app.post(

        "/registration",

        limiters.registrationLimiter,

        success

    )

    app.post(

        "/refresh",

        limiters.refreshLimiter,

        success

    )

    // Test-only simulated authenticated identity.
    // This route never exists in the real FleetOS server.

    app.post(

        "/gps/:userId",

        (req, res, next) => {

            req.user = {

                userId: req.params.userId,

                companyId: "test-company",

                role: "driver"

            }

            next()
        },

        limiters.gpsLimiter,

        success

    )

    app.use(errorHandler)

    return app
}

// ==================== START TESTS ====================

const runTests = async () => {

    const app = createTestApp()

    const server = await new Promise(resolve => {

        const instance = app.listen(

            0,

            "127.0.0.1",

            () => resolve(instance)

        )
    })

    const testUrl =

        `http://127.0.0.1:${server.address().port}`

    try {

        // ==================== TEST 1 ====================

        for (let i = 0; i < 2; i++) {

            const response = await request(
                testUrl,
                "/global"
            )

            assert.equal(response.status, 200)
        }

        const blockedGlobal = await request(

            testUrl,

            "/global",

            {

                headers: {

                    "X-Forwarded-For": "203.0.113.10"

                }
            }
        )

        verifyBlocked(blockedGlobal)

        console.log(
            "[PASS] Global rate limit, HTTP 429 and forwarded IP protection"
        )

        // ==================== TEST 2 ====================

        // Successful logins should not exhaust
        // the failed-login quota.

        for (let i = 0; i < 3; i++) {

            const response = await post(

                testUrl,

                "/login",

                {

                    email: "driver@example.test",

                    password: "fixture-success"

                }
            )

            assert.equal(response.status, 200)
        }

        const firstFailure = await post(

            testUrl,

            "/login",

            {

                email: "driver@example.test",

                password: "wrong"

            }
        )

        assert.equal(firstFailure.status, 401)

        const secondFailure = await post(

            testUrl,

            "/login",

            {

                email: " DRIVER@example.test ",

                password: "wrong"

            }
        )

        assert.equal(secondFailure.status, 401)

        verifyBlocked(

            await post(testUrl, "/login", {

                email: "driver@example.test",

                password: "wrong"

            })
        )

        const differentAccount = await post(

            testUrl,

            "/login",

            {

                email: "another@example.test",

                password: "wrong"

            }
        )

        assert.equal(differentAccount.status, 401)

        verifyBlocked(

            await post(testUrl, "/login", {

                email: "third@example.test",

                password: "wrong"

            })
        )

        console.log(
            "[PASS] Login IP protection, normalized account quota and successful login handling"
        )

        // ==================== TEST 3 ====================

        for (const path of [

            "/registration",

            "/refresh"

        ]) {

            for (let i = 0; i < 2; i++) {

                const response = await post(
                    testUrl,
                    path
                )

                assert.equal(response.status, 200)
            }

            verifyBlocked(
                await post(testUrl, path)
            )
        }

        console.log(
            "[PASS] Independent registration and refresh rate limits"
        )

        // ==================== TEST 4 ====================

        for (let i = 0; i < 2; i++) {

            const response = await post(

                testUrl,

                "/gps/driver-a"

            )

            assert.equal(response.status, 200)
        }

        verifyBlocked(

            await post(

                testUrl,

                "/gps/driver-a"

            )
        )

        const driverB = await post(

            testUrl,

            "/gps/driver-b"

        )

        assert.equal(driverB.status, 200)

        // Verify actual FleetOS middleware integration.

        const login = await post(

            LIVE_URL,

            "/api/auth/login"

        )

        assert.equal(login.status, 400)

        const loginPolicy =

            login.headers.get("ratelimit-policy") || ""

        assert.ok(
            loginPolicy.includes("fleetos-api")
        )

        assert.ok(
            loginPolicy.includes("fleetos-login-ip")
        )

        assert.ok(
            loginPolicy.includes("fleetos-login-account")
        )

        const registration = await post(

            LIVE_URL,

            "/api/auth/register-company"

        )

        assert.equal(registration.status, 400)

        assert.ok(

            registration.headers

                .get("ratelimit-policy")

                ?.includes("fleetos-registration")

        )

        const refresh = await post(

            LIVE_URL,

            "/api/auth/refresh"

        )

        assert.equal(refresh.status, 401)

        assert.ok(

            refresh.headers

                .get("ratelimit-policy")

                ?.includes("fleetos-refresh")

        )

        const unauthorizedGPS = await post(

            LIVE_URL,

            "/api/gps/location"

        )

        assert.equal(unauthorizedGPS.status, 401)

        // Existing Company A driver account.
        // Use the user ID, not the driver profile ID.

        const driverToken = generateAccessToken({

            _id: "6b2a36b864d2a0866d8d7c13",

            role: "driver",

            companyId: "6b104797ecddcf8752e36ca4"

        })

        // Empty GPS input must fail validation
        // before any database write.

        const authenticatedGPS = await post(

            LIVE_URL,

            "/api/gps/location",

            {},

            {

                Authorization: `Bearer ${driverToken}`

            }
        )

        assert.equal(authenticatedGPS.status, 400)

        assert.ok(

            authenticatedGPS.headers

                .get("ratelimit-policy")

                ?.includes("fleetos-gps")

        )

        console.log(
            "[PASS] GPS driver isolation and live FleetOS limiter integration"
        )

        console.log(
            "\nAll 4 essential rate limiting tests passed."
        )

    } finally {

        await new Promise(resolve => {

            server.close(resolve)

        })
    }
}

runTests().catch(error => {

    console.error("[FAIL]", error.message)

    process.exitCode = 1

})