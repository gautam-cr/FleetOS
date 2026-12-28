require("dotenv").config()

const assert = require("node:assert/strict")

const {

    LIMITS,

    validateBodyStructure,

    parseFlatParameters

} = require("../middleware/requestProtection")

const {

    generateAccessToken

} = require("../utils/generateToken")

const BASE_URL =

    `http://localhost:${process.env.PORT || 5000}`

// ==================== REQUEST HELPER ====================

const request = async (path, options = {}) => {

    const response = await fetch(

        `${BASE_URL}${path}`,

        {

            ...options,

            signal: AbortSignal.timeout(30000)

        }
    )

    return {

        status: response.status,

        body: await response.json()

    }
}

const postRaw = (

    path,

    body,

    contentType = "application/json"

) => {

    return request(path, {

        method: "POST",

        headers: {

            "Content-Type": contentType

        },

        body

    })
}

const verifyRejected = (

    response,

    expectedStatus,

    expectedMessage

) => {

    assert.equal(

        response.status,

        expectedStatus,

        response.body.message

    )

    assert.equal(response.body.success, false)

    assert.equal(response.body.errorStack, undefined)

    assert.ok(response.body.requestId)

    if (expectedMessage) {

        assert.equal(

            response.body.message,

            expectedMessage

        )
    }
}

// ==================== RUN TESTS ====================

const runTests = async () => {

    // ==================== TEST 1 ====================

    const injectionPayloads = [

        '{"email":{"$ne":null},"password":"test"}',

        '{"__proto__":{"polluted":true}}',

        '{"data":{"constructor":{"prototype":{"polluted":true}}}}',

        '{"customer.name":"Invalid field"}'

    ]

    for (const payload of injectionPayloads) {

        const result = await postRaw(

            "/api/auth/login",

            payload

        )

        verifyRejected(

            result,

            400,

            "Unsafe request field name"

        )
    }

    assert.equal(

        Object.prototype.polluted,

        undefined

    )

    console.log(

        "[PASS] NoSQL operator and unsafe object key protection"

    )

    // ==================== TEST 2 ====================

    const duplicate = await request(

        "/api/analytics/trends?granularity=day&%67ranularity=month"

    )

    verifyRejected(

        duplicate,

        400,

        "Duplicate request parameter"

    )

    const nestedQuery = await request(

        "/api/analytics/trends?search%5B%24ne%5D=test"

    )

    verifyRejected(

        nestedQuery,

        400,

        "Unsafe request field name"

    )

    const malformedQuery = await request(

        "/api/analytics/trends?search=%ZZ"

    )

    verifyRejected(

        malformedQuery,

        400,

        "Malformed URL encoding"

    )

    const oversizedQuery = await request(

        "/api/analytics/trends?search=" +

        "a".repeat(LIMITS.maxQueryBytes + 1)

    )

    verifyRejected(

        oversizedQuery,

        414,

        "Query string is too long"

    )

    console.log(

        "[PASS] Duplicate, nested, malformed and oversized query protection"

    )

    // ==================== TEST 3 ====================

    assert.throws(() => {

        validateBodyStructure({

            deliveries: Array(

                LIMITS.maxArrayLength + 1

            ).fill("test")

        })

    }, /Request array is too large/)

    let nested = { value: "test" }

    for (let i = 0; i < LIMITS.maxDepth + 1; i++) {

        nested = { child: nested }
    }

    assert.throws(() => {

        validateBodyStructure(nested)

    }, /Request body nesting is too deep/)

    assert.throws(() => {

        validateBodyStructure({

            weight: Infinity

        })

    }, /Invalid numeric request value/)

    const arrayBody = await postRaw(

        "/api/auth/login",

        '["invalid"]'

    )

    verifyRejected(

        arrayBody,

        400,

        "Request body must be an object"

    )

    const invalidContentType = await postRaw(

        "/api/auth/login",

        "unsupported body",

        "text/plain"

    )

    verifyRejected(

        invalidContentType,

        415,

        "Unsupported request content type"

    )

    const unsafeForm = await postRaw(

        "/api/auth/login",

        "email%5B%24ne%5D=test",

        "application/x-www-form-urlencoded"

    )

    verifyRejected(

        unsafeForm,

        400,

        "Unsafe request field name"

    )

    const duplicateForm = await postRaw(

        "/api/auth/login",

        "email=first&%65mail=second",

        "application/x-www-form-urlencoded"

    )

    verifyRejected(

        duplicateForm,

        400,

        "Duplicate request parameter"

    )

    console.log(

        "[PASS] Body structure, array limits, content types and form protection"

    )

    // ==================== TEST 4 ====================

    const validData = {

        description: "Package worth $500. Handle with care.",

        pickupAddress: {

            city: "Aluva",

            location: {

                type: "Point",

                coordinates: [76.35, 10.1]

            }
        },

        deliveryIds: [

            "6b30a14441dcbb8b0f1c36c2",

            "6b30b0ab1b1cee0ff4afb04b"

        ],

        active: true,

        remarks: null

    }

    const originalData = JSON.stringify(validData)

    validateBodyStructure(validData)

    assert.equal(

        JSON.stringify(validData),

        originalData,

        "Valid request data must not be modified"

    )

    const parsed = parseFlatParameters(

        "email=test%40example.test&password=Example%24123"

    )

    assert.equal(parsed.email, "test@example.test")

    assert.equal(parsed.password, "Example$123")

    // Confirm flat form input reaches
    // the existing login service.

    const validForm = await postRaw(

        "/api/auth/login",

        "email=test%40example.test",

        "application/x-www-form-urlencoded"

    )

    verifyRejected(

        validForm,

        400,

        "Invalid password length or format"

    )

    // Existing Company Admin A.
    // Generate a fresh Phase 14.3 access token.

    const accessToken = generateAccessToken({

        _id: "6b104797ecddcf8752e36ca5",

        role: "company_admin",

        companyId: "6b104797ecddcf8752e36ca4"

    })

    const analytics = await request(

        "/api/analytics/trends?granularity=day",

        {

            headers: {

                Authorization: `Bearer ${accessToken}`

            }
        }
    )

    assert.equal(

        analytics.status,

        200,

        analytics.body.message

    )

    assert.equal(analytics.body.success, true)

    console.log(

        "[PASS] Valid nested JSON, flat forms and existing analytics compatibility"

    )

    console.log(

        "\nAll 4 essential request protection tests passed."

    )
}

runTests().catch(error => {

    console.error("[FAIL]", error.message)

    process.exitCode = 1

})