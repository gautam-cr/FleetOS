require("dotenv").config()

const assert = require("node:assert/strict")

const {
    getSecurityConfig
} = require("../config/security")

const errorHandler = require("../middleware/errorHandler")

const config = getSecurityConfig()

const BASE_URL =
    `http://localhost:${config.port}`

const request = async (path, options = {}) => {

    return fetch(`${BASE_URL}${path}`, {

        ...options,

        signal: AbortSignal.timeout(10000)

    })
}

const runTests = async () => {

    // ==================== TEST 1 ====================

    const health = await request("/")

    assert.equal(health.status, 200)

    assert.equal(
        health.headers.get("x-powered-by"),
        null
    )

    assert.equal(
        health.headers.get("x-content-type-options"),
        "nosniff"
    )

    const requestId =
        health.headers.get("x-request-id")

    assert.ok(requestId)

    const secondHealth = await request("/")

    assert.notEqual(

        secondHealth.headers.get("x-request-id"),

        requestId
    )

    console.log(
        "[PASS] Security headers and unique request identification"
    )

    // ==================== TEST 2 ====================

    const allowedOrigin = await request("/", {

        headers: {
            Origin: config.clientOrigin
        }
    })

    assert.equal(allowedOrigin.status, 200)

    assert.equal(

        allowedOrigin.headers.get(
            "access-control-allow-origin"
        ),

        config.clientOrigin
    )

    const deniedOrigin = await request("/", {

        headers: {
            Origin: "https://unauthorized.example"
        }
    })

    assert.equal(deniedOrigin.status, 403)

    assert.equal(

        deniedOrigin.headers.get(
            "access-control-allow-origin"
        ),

        null
    )

    console.log(
        "[PASS] Allowed origin and unauthorized origin rejection"
    )

    // ==================== TEST 3 ====================

    const missing = await request(
        "/api/nonexistent-security-test"
    )

    assert.equal(missing.status, 404)

    const missingBody = await missing.json()

    assert.equal(missingBody.success, false)

    assert.equal(missingBody.errorStack, undefined)

    assert.equal(

        missingBody.requestId,

        missing.headers.get("x-request-id")
    )

    const unauthorized = await request(
        "/api/auth/me"
    )

    assert.equal(unauthorized.status, 401)

    const unauthorizedBody =
        await unauthorized.json()

    assert.equal(
        unauthorizedBody.errorStack,
        undefined
    )

    const malformed = await request(
        "/api/auth/login",
        {

            method: "POST",

            headers: {
                "Content-Type": "application/json"
            },

            body: '{"email":'

        }
    )

    assert.equal(malformed.status, 400)

    const malformedBody = await malformed.json()

    assert.equal(
        malformedBody.message,
        "Invalid request body"
    )

    assert.equal(
        malformedBody.errorStack,
        undefined
    )

    const oversized = await request(
        "/api/auth/login",
        {

            method: "POST",

            headers: {
                "Content-Type": "application/json"
            },

            body: JSON.stringify({

                data: "x".repeat(110 * 1024)

            })
        }
    )

    assert.equal(oversized.status, 413)

    // Simulate an internal error without adding a test API.

    const secretError = new Error(
        "PRIVATE_INTERNAL_INFORMATION"
    )

    let capturedStatus
    let capturedBody

    const mockResponse = {

        headersSent: false,

        set() {
            return this
        },

        status(code) {

            capturedStatus = code

            return this
        },

        json(body) {

            capturedBody = body

            return this
        }
    }

    errorHandler(

        secretError,

        { requestId: "security-unit-test" },

        mockResponse,

        () => assert.fail(
            "Unexpected next() call"
        )
    )

    assert.equal(capturedStatus, 500)

    assert.equal(capturedBody.errorStack, undefined)

    assert.ok(
        !JSON.stringify(capturedBody).includes(
            "PRIVATE_INTERNAL_INFORMATION"
        )
    )

    console.log(
        "[PASS] Safe error responses, authentication and payload protection"
    )

    // ==================== TEST 4 ====================

    const productionEnv = {

        NODE_ENV: "production",

        PORT: "5000",

        CONNECTION_STRING: "mongodb://localhost:27017/test",

        CLIENT_ORIGIN: "https://fleetos.example",

        ACCESS_TOKEN_SECRET: "a".repeat(64),

        REFRESH_TOKEN_SECRET: "b".repeat(64)
    }

    assert.equal(
        getSecurityConfig(productionEnv).isProduction,
        true
    )

    assert.throws(() => {

        getSecurityConfig({

            ...productionEnv,

            ACCESS_TOKEN_SECRET: "short"

        })
    })

    assert.throws(() => {

        getSecurityConfig({

            ...productionEnv,

            REFRESH_TOKEN_SECRET:
                productionEnv.ACCESS_TOKEN_SECRET

        })
    })

    assert.throws(() => {

        getSecurityConfig({

            ...productionEnv,

            CLIENT_ORIGIN: "http://fleetos.example"

        })
    })

    assert.throws(() => {

        getSecurityConfig({

            ...productionEnv,

            CONNECTION_STRING: ""

        })
    })

    console.log(
        "[PASS] Production configuration and secret validation"
    )

    console.log(
        "\nAll 4 essential security baseline tests passed."
    )
}

runTests().catch(error => {

    console.error("[FAIL]", error.message)

    process.exitCode = 1

})