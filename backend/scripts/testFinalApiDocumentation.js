const assert = require("node:assert/strict")

const SwaggerParser = require(
    "@apidevtools/swagger-parser"
)

const document = require("../docs/openapi")

const BASE_URL = (
    process.env.TEST_BASE_URL ||
    "http://localhost:5000"
).replace(/\/$/, "")

const MANAGEMENT = [
    "company_admin",
    "dispatcher"
]

const TENANT_ROLES = [
    "company_admin",
    "dispatcher",
    "driver",
    "customer"
]

const ADMIN = ["company_admin"]

const SUPER_ADMIN = ["super_admin"]

let passed = 0


const test = async (name, handler) => {

    await handler()

    passed++

    console.log(`[PASS] ${name}`)
}


// ==================== EXPECTED ENDPOINTS ====================

const expectedRoutes = [

    // Notifications

    [
        "get",
        "/api/notifications",
        TENANT_ROLES
    ],

    [
        "get",
        "/api/notifications/unread-count",
        TENANT_ROLES
    ],

    [
        "patch",
        "/api/notifications/read-all",
        TENANT_ROLES
    ],

    [
        "patch",
        "/api/notifications/{id}/read",
        TENANT_ROLES
    ],

    // Alerts

    [
        "get",
        "/api/alerts",
        MANAGEMENT
    ],

    [
        "get",
        "/api/alerts/{id}",
        MANAGEMENT
    ],

    [
        "patch",
        "/api/alerts/{id}/acknowledge",
        MANAGEMENT
    ],

    [
        "patch",
        "/api/alerts/{id}/resolve",
        MANAGEMENT
    ],

    // Company analytics

    ...[
        "overview",
        "deliveries",
        "trips",
        "fleet",
        "drivers",
        "routes",
        "trends",
        "reports/{type}"
    ].map(endpoint => [

        "get",
        `/api/analytics/${endpoint}`,
        MANAGEMENT
    ]),

    // Platform analytics

    ...[
        "overview",
        "companies",
        "companies/{id}"
    ].map(endpoint => [

        "get",
        `/api/analytics/platform/${endpoint}`,
        SUPER_ADMIN
    ]),

    // Audit logs

    [
        "get",
        "/api/audit-logs",
        ADMIN
    ],

    [
        "get",
        "/api/audit-logs/{id}",
        ADMIN
    ],

    [
        "get",
        "/api/audit-logs/platform",
        SUPER_ADMIN
    ],

    [
        "get",
        "/api/audit-logs/platform/{id}",
        SUPER_ADMIN
    ]
]


const run = async () => {

    console.log(
        "\nFleetOS Phase 15.7 Final API Documentation Tests\n"
    )


    // ==================== TEST 1 ====================

    await test(
        "Complete OpenAPI schema validation",
        async () => {

            await SwaggerParser.validate(
                structuredClone(document)
            )

            const methods = [
                "get",
                "post",
                "patch",
                "put",
                "delete"
            ]

            const operations = Object.values(
                document.paths
            ).flatMap(path =>

                Object.entries(path)

                    .filter(([method]) =>
                        methods.includes(method)
                    )

                    .map(([, operation]) =>
                        operation
                    )
            )

            assert.ok(
                operations.every(
                    operation => operation.operationId
                )
            )

            const operationIds = operations.map(
                operation => operation.operationId
            )

            assert.equal(
                new Set(operationIds).size,
                operations.length
            )

            assert.ok(
                operations.length >= 98,

                `Expected at least 98 operations. Found ${operations.length}`
            )

            assert.equal(
                Object.keys(
                    document["x-socket-io"].events
                ).length,

                14
            )

            console.log(
                `       REST operations: ${operations.length}`
            )

            console.log(
                "       Socket.IO events: 14"
            )
        }
    )


    // ==================== TEST 2 ====================

    await test(
        "All 23 new endpoints and RBAC documentation",
        async () => {

            assert.equal(expectedRoutes.length, 23)

            for (
                const [method, path, roles]
                of expectedRoutes
            ) {

                const operation =
                    document.paths[path]?.[method]

                assert.ok(
                    operation,

                    `Missing ${method.toUpperCase()} ${path}`
                )

                assert.deepEqual(

                    [...operation["x-roles"]].sort(),

                    [...roles].sort()
                )

                assert.ok(

                    operation.security.some(
                        security =>
                            "bearerAuth" in security
                    ),

                    `Missing authentication: ${path}`
                )

                assert.ok(operation.responses[401])

                assert.ok(operation.responses[403])
            }
        }
    )


    // ==================== TEST 3 ====================

    await test(
        "CSV export, alert lifecycle and audit privacy",
        async () => {

            const report =
                document.paths[
                    "/api/analytics/reports/{type}"
                ].get

            const content =
                report.responses[200].content

            assert.ok(content["application/json"])

            assert.ok(content["text/csv"])

            const resolveAlert =
                document.paths[
                    "/api/alerts/{id}/resolve"
                ].patch

            assert.equal(
                resolveAlert.requestBody.required,
                true
            )

            const resolutionSchema =
                document.components.schemas.ResolveAlertRequest

            assert.ok(
                resolutionSchema.required.includes(
                    "resolutionReason"
                )
            )

            assert.equal(
                resolutionSchema.additionalProperties,
                false
            )

            const auditSchema =
                document.components.schemas.AuditLogEntry

            for (const field of [

                "password",

                "accessToken",

                "refreshToken",

                "clientIpHash",

                "authorization",

                "requestBody",

                "responseBody"

            ]) {

                assert.ok(

                    !Object.hasOwn(
                        auditSchema.properties,
                        field
                    ),

                    `Sensitive audit field: ${field}`
                )
            }

            const companyAudit =
                document.paths[
                    "/api/audit-logs"
                ].get

            assert.ok(
                !companyAudit.parameters.some(
                    parameter =>
                        parameter.name === "companyId"
                )
            )

            const platformAudit =
                document.paths[
                    "/api/audit-logs/platform"
                ].get

            assert.ok(
                platformAudit.parameters.some(
                    parameter =>
                        parameter.name === "companyId"
                )
            )

            for (const path of [

                "/api/notifications/read-all",

                "/api/notifications/{id}/read"

            ]) {

                assert.ok(

                    !document.paths[path].patch.requestBody
                )
            }
        }
    )


    // ==================== TEST 4 ====================

    await test(
        "Live Swagger documentation and authentication",
        async () => {

            const response = await fetch(

                `${BASE_URL}/openapi.json`,

                {
                    signal: AbortSignal.timeout(10000)
                }
            )

            assert.equal(response.status, 200)

            const liveDocument = await response.json()

            for (
                const [method, path]
                of expectedRoutes
            ) {

                assert.ok(

                    liveDocument.paths[path]?.[method],

                    `Missing live endpoint: ${path}`
                )
            }

            assert.deepEqual(

                liveDocument["x-socket-io"],

                document["x-socket-io"]
            )

            const protectedEndpoints = [

                "/api/notifications/unread-count",

                "/api/analytics/platform/overview",

                "/api/audit-logs"

            ]

            for (const endpoint of protectedEndpoints) {

                const result = await fetch(

                    `${BASE_URL}${endpoint}`,

                    {
                        signal: AbortSignal.timeout(10000)
                    }
                )

                assert.equal(

                    result.status,

                    401,

                    `Authentication failed: ${endpoint}`
                )
            }
        }
    )

    console.log(
        `\nPhase 15.7: ${passed}/4 essential tests passed.`
    )
}

run().catch(error => {

    console.error(
        "\n[FAIL]",
        error.message
    )

    process.exitCode = 1
})