require("dotenv").config()

const assert = require("node:assert/strict")
const express = require("express")

const SwaggerParser =
    require("@apidevtools/swagger-parser")

const openApiDocument =
    require("../docs/openapi")

const {

    mountDocumentation,

    isLocalDocumentationRequest

} = require("../docs/mountDocumentation")

const PORT = Number(process.env.PORT || 5000)

const BASE_URL =
    `http://localhost:${PORT}`

let passed = 0


const pass = message => {

    passed++

    console.log(`[PASS] ${message}`)
}


// ==================== TEST 1 ====================
// OpenAPI schema validation

const testSpecification = async () => {

    await SwaggerParser.validate(

        structuredClone(openApiDocument),

        {

            resolve: {

                external: false
            }
        }
    )

    assert.equal(

        openApiDocument.openapi,

        "3.0.3"
    )

    assert.ok(
        openApiDocument.paths["/"].get
    )

    assert.ok(
        openApiDocument.paths["/health/live"].get
    )

    assert.ok(
        openApiDocument.paths["/health/ready"].get
    )

    assert.ok(

        openApiDocument.components
            .securitySchemes.bearerAuth
    )

    assert.ok(

        openApiDocument.components
            .securitySchemes.refreshCookie
    )

    pass(
        "OpenAPI specification and reusable security schemas"
    )
}


// ==================== TEST 2 ====================
// Swagger UI and JSON endpoints

const testDocumentationEndpoints = async () => {

    const response = await fetch(

        `${BASE_URL}/openapi.json`,

        {

            signal: AbortSignal.timeout(5000)
        }
    )

    assert.equal(response.status, 200)

    assert.equal(

        response.headers.get("cache-control"),

        "no-store"
    )

    const document = await response.json()

    assert.deepEqual(
        document,
        openApiDocument
    )

    const ui = await fetch(

        `${BASE_URL}/docs/`,

        {

            signal: AbortSignal.timeout(5000)
        }
    )

    assert.equal(ui.status, 200)

    const html = await ui.text()

    assert.ok(

        html.includes(
            "FleetOS API Documentation"
        )
    )

    const csp = ui.headers.get(
        "content-security-policy"
    )

    assert.ok(
        csp?.includes("script-src 'self'")
    )

    assert.ok(
        csp?.includes("connect-src 'self'")
    )

    const init = await fetch(

        `${BASE_URL}/docs/swagger-ui-init.js`,

        {

            signal: AbortSignal.timeout(5000)
        }
    )

    assert.equal(init.status, 200)

    assert.ok(

        (await init.text()).includes(
            "/openapi.json"
        )
    )

    pass(
        "Swagger UI, JSON specification and documentation security headers"
    )
}


// ==================== TEST 3 ====================
// Local access and production restrictions

const testDocumentationSecurity = async () => {

    const local = {

        socket: {

            remoteAddress: "127.0.0.1"
        },

        headers: {

            host: `localhost:${PORT}`
        }
    }

    assert.equal(

        isLocalDocumentationRequest(local, PORT),

        true
    )

    assert.equal(

        isLocalDocumentationRequest({

            ...local,

            socket: {

                remoteAddress: "192.0.2.10"
            }

        }, PORT),

        false
    )

    assert.equal(

        isLocalDocumentationRequest({

            ...local,

            headers: {

                host: "example.org"
            }

        }, PORT),

        false
    )

    const productionApp = express()

    const enabled = mountDocumentation(

        productionApp,

        {

            nodeEnv: "production",

            port: PORT
        }
    )

    assert.equal(enabled, false)

    const server = await new Promise(
        (resolve, reject) => {

            const instance =
                productionApp.listen(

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

        const docs = await fetch(

            `${url}/docs/`,

            {

                signal: AbortSignal.timeout(5000)
            }
        )

        assert.equal(docs.status, 404)

        const json = await fetch(

            `${url}/openapi.json`,

            {

                signal: AbortSignal.timeout(5000)
            }
        )

        assert.equal(json.status, 404)

    } finally {

        await new Promise(resolve => {

            server.close(resolve)
        })
    }

    pass(
        "Local-only documentation and production access restrictions"
    )
}


// ==================== RUN ESSENTIAL TESTS ====================

const runTests = async () => {

    try {

        await testSpecification()

        await testDocumentationEndpoints()

        await testDocumentationSecurity()

        console.log(

            `\nAll ${passed} Phase 15.3 OpenAPI tests passed`
        )

    } catch (error) {

        console.error(

            "\n[FAIL]",

            error.message
        )

        process.exitCode = 1
    }
}

runTests()