require("dotenv").config()

const assert = require("node:assert/strict")
const http = require("node:http")

const SwaggerParser =
    require("@apidevtools/swagger-parser")

const document = require("../docs/openapi")

const {
    isAllowedRequestOrigin
} = require("../utils/requestOriginUtils")

const port = Number(process.env.PORT || 5000)

const baseUrl = `http://localhost:${port}`

const request = (
    path,
    method = "GET",
    headers = {},
    body
) => {

    return new Promise((resolve, reject) => {

        const payload =
            body === undefined
                ? undefined
                : JSON.stringify(body)

        const req = http.request(
            `${baseUrl}${path}`,
            {
                method,
                headers: {
                    ...headers,
                    ...(payload !== undefined
                        ? {
                            "Content-Type": "application/json",
                            "Content-Length":
                                Buffer.byteLength(payload)
                        }
                        : {})
                }
            },

            res => {

                let data = ""

                res.on("data", chunk => {
                    data += chunk
                })

                res.on("end", () => {

                    try {

                        resolve({
                            status: res.statusCode,
                            headers: res.headers,
                            body: JSON.parse(data)
                        })

                    } catch (error) {

                        reject(error)
                    }
                })
            }
        )

        req.setTimeout(10000, () => {
            req.destroy(
                new Error("Request timed out")
            )
        })

        req.on("error", reject)

        if (payload !== undefined) {
            req.write(payload)
        }

        req.end()
    })
}

const run = async () => {

    // ==================== TEST 1 ====================

    await SwaggerParser.validate(
        structuredClone(document),
        {
            resolve: {
                external: false
            }
        }
    )

    const expected = [

        ["post", "/api/auth/register-company"],

        ["post", "/api/auth/login"],

        ["get", "/api/auth/me"],

        ["post", "/api/auth/refresh"],

        ["post", "/api/auth/logout"],

        ["get", "/api/companies"],

        ["get", "/api/companies/me"],

        ["patch", "/api/companies/me"],

        ["get", "/api/companies/{id}"],

        ["patch", "/api/companies/{id}/activate"],

        ["patch", "/api/companies/{id}/deactivate"]
    ]

    for (const [method, path] of expected) {

        assert.ok(
            document.paths[path]?.[method],
            `Missing ${method.toUpperCase()} ${path}`
        )
    }

    const operationCount = Object.values(
        document.paths
    ).reduce((count, path) => {

        return count + Object.keys(path).filter(
            method => [
                "get",
                "post",
                "patch",
                "put",
                "delete"
            ].includes(method)
        ).length

    }, 0)

    assert.equal(operationCount, 14)

    assert.deepEqual(
        document.paths["/api/auth/me"].get.security,
        [{ bearerAuth: [] }]
    )

    assert.deepEqual(
        document.paths["/api/auth/refresh"].post.security,
        [{ refreshCookie: [] }]
    )

    assert.deepEqual(
        document.paths["/api/companies"].get["x-roles"],
        ["super_admin"]
    )

    assert.deepEqual(
        document.paths["/api/companies/me"].patch["x-roles"],
        ["company_admin"]
    )

    console.log(
        "[PASS] OpenAPI validation and all 14 operations"
    )

    // ==================== TEST 2 ====================

    const settings = {
        nodeEnv: "development",
        port: 5000,
        clientOrigin: "http://localhost:5173"
    }

    const localRequest = {

        socket: {
            remoteAddress: "127.0.0.1"
        },

        headers: {
            host: "localhost:5000",
            "sec-fetch-site": "same-origin"
        }
    }

    assert.equal(
        isAllowedRequestOrigin(
            localRequest,
            "http://localhost:5000",
            settings
        ),
        true
    )

    assert.equal(
        isAllowedRequestOrigin(
            localRequest,
            "https://untrusted.example",
            settings
        ),
        false
    )

    assert.equal(
        isAllowedRequestOrigin(
            {
                ...localRequest,
                socket: {
                    remoteAddress: "192.0.2.10"
                }
            },
            "http://localhost:5000",
            settings
        ),
        false
    )

    assert.equal(
        isAllowedRequestOrigin(
            localRequest,
            "http://localhost:5000",
            {
                ...settings,
                nodeEnv: "production",
                clientOrigin: "https://fleetos.example"
            }
        ),
        false
    )

    assert.equal(
        isAllowedRequestOrigin(
            {
                ...localRequest,
                headers: {
                    host: "localhost:6000"
                }
            },
            "http://localhost:6000",
            settings
        ),
        false
    )

    assert.equal(
        isAllowedRequestOrigin(
            {
                ...localRequest,
                headers: {
                    ...localRequest.headers,
                    "sec-fetch-site": "cross-site"
                }
            },
            "http://localhost:5000",
            settings
        ),
        false
    )

    console.log(
        "[PASS] Development origin and production isolation"
    )

    // ==================== TEST 3 ====================

    const swaggerResponse = await request(
        "/openapi.json"
    )

    assert.equal(
        swaggerResponse.status,
        200
    )

    assert.deepEqual(
        swaggerResponse.body,
        document
    )

    const protectedResponse = await request(
        "/api/companies"
    )

    assert.equal(
        protectedResponse.status,
        401
    )

    console.log(
        "[PASS] Live documentation and protected company endpoint"
    )

    // ==================== TEST 4 ====================

    const localLogin = await request(
        "/api/auth/login",
        "POST",
        {
            Origin: baseUrl,
            "Sec-Fetch-Site": "same-origin"
        },
        {}
    )

    assert.equal(localLogin.status, 400)

    assert.equal(
        localLogin.headers["access-control-allow-origin"],
        baseUrl
    )

    const foreignLogin = await request(
        "/api/auth/login",
        "POST",
        {
            Origin: "https://untrusted.example"
        },
        {}
    )

    assert.equal(foreignLogin.status, 403)

    const crossSiteLogin = await request(
        "/api/auth/login",
        "POST",
        {
            Origin:
                process.env.CLIENT_ORIGIN ||
                "http://localhost:5173",

            "Sec-Fetch-Site": "cross-site"
        },
        {}
    )

    assert.equal(crossSiteLogin.status, 403)

    console.log(
        "[PASS] Swagger login access and cross-site protection"
    )

    console.log(
        "\nAll 4 Phase 15.4 essential tests passed."
    )
}

run().catch(error => {

    console.error("[FAIL]", error.message)

    process.exitCode = 1
})