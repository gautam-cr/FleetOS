require("dotenv").config()

const mongoose = require("mongoose")

const assert = require("node:assert/strict")

const connect = require("../config/db")

const User = require("../models/userModel")

const Company = require("../models/companyModel")

const {

    generateAccessToken

} = require("../utils/generateToken")

const {

    encodeCsvCell,

    buildCsv

} = require("../utils/analyticsCsvUtils")


const COMPANY_A = "6b104797ecddcf8752e36ca4"

const BASE_URL =

    `http://localhost:${process.env.PORT || 5000}/api/analytics/reports`

const REPORT_TYPES = [

    "overview",

    "deliveries",

    "trips",

    "fleet",

    "drivers",

    "routes",

    "trends"
]


// ==================== CSV PARSER ====================

const parseCsv = text => {

    const input = text.replace(/^\uFEFF/, "")

    const rows = []

    let row = []

    let field = ""

    let quoted = false

    for (let index = 0; index < input.length; index++) {

        const character = input[index]

        if (character === '"') {

            if (

                quoted &&

                input[index + 1] === '"'

            ) {

                field += '"'

                index++

            } else {

                quoted = !quoted
            }

            continue
        }

        if (!quoted && character === ",") {

            row.push(field)

            field = ""

            continue
        }

        if (

            !quoted &&

            (character === "\r" || character === "\n")

        ) {

            if (

                character === "\r" &&

                input[index + 1] === "\n"

            ) {

                index++
            }

            row.push(field)

            rows.push(row)

            row = []

            field = ""

            continue
        }

        field += character
    }

    if (row.length || field.length) {

        row.push(field)

        rows.push(row)
    }

    assert.equal(quoted, false)

    return rows
}


// ==================== HTTP REQUEST ====================

const request = async (

    type,

    token,

    expectedStatus,

    query = ""
) => {

    const headers = {}

    if (token) {

        headers.Authorization = `Bearer ${token}`
    }

    const response = await fetch(

        `${BASE_URL}/${type}${query}`,

        {

            headers,

            signal: AbortSignal.timeout(30000)
        }
    )

    const body = Buffer.from(

        await response.arrayBuffer()
    )

    assert.equal(

        response.status,

        expectedStatus,

        body.toString("utf8")
    )

    return {

        status: response.status,

        headers: response.headers,

        body
    }
}


// ==================== VERIFY CSV METADATA ====================

const getMetadata = (rows, metric) => {

    const row = rows.find(

        row =>

            row[0] === "metadata" &&

            row[3] === metric
    )

    assert.ok(

        row,

        `Missing metadata: ${metric}`
    )

    return row[4]
}


// ==================== VERIFY CSV RESPONSE ====================

const verifyCsv = (

    response,

    reportType,

    companyId,

    scope = "full"
) => {

    assert.ok(

        response.headers.get("content-type")

            .includes("text/csv")
    )

    assert.ok(

        response.headers.get("content-disposition")

            .includes(`fleetos-${reportType}-${scope}`)
    )

    assert.ok(

        response.headers.get("cache-control")

            .includes("no-store")
    )

    // Verify UTF-8 BOM.

    assert.deepEqual(

        [...response.body.subarray(0, 3)],

        [239, 187, 191]
    )

    const rows = parseCsv(

        response.body.toString("utf8")
    )

    assert.deepEqual(

        rows[0],

        [

            "section",

            "record_id",

            "record_label",

            "metric",

            "value"
        ]
    )

    assert.equal(

        getMetadata(rows, "reportType"),

        reportType
    )

    assert.equal(

        getMetadata(rows, "companyId"),

        companyId.toString()
    )

    assert.equal(

        getMetadata(rows, "scope"),

        scope
    )

    assert.ok(

        rows.some(row => row[0] === "summary")
    )

    const detailSections = [

        "vehicle",

        "driver",

        "trip_comparison",

        "trend"
    ]

    const detailIds = new Set(

        rows

            .filter(

                row =>

                    detailSections.includes(row[0])
            )

            .map(row => row[1])
    )

    assert.equal(

        detailIds.size,

        Number(

            getMetadata(rows, "detailRowsIncluded")
        )
    )

    assert.ok(

        rows.every(row => row.length === 5)
    )

    if (scope === "summary") {

        assert.equal(detailIds.size, 0)
    }

    if (scope === "full") {

        assert.equal(

            detailIds.size,

            Number(getMetadata(rows, "totalDetails"))
        )
    }

    return rows
}


// ==================== MAIN TEST ====================

const runTests = async () => {

    try {

        if (process.env.NODE_ENV === "production") {

            throw new Error(

                "Development test must not run in production"
            )
        }

        if (

            !/^mongodb:\/\/(?:localhost|127\.0\.0\.1)(?::\d+)?\//i.test(

                process.env.CONNECTION_STRING || ""
            )

        ) {

            throw new Error(

                "Local MongoDB connection required"
            )
        }


// ==================== TEST 1: CSV PROTECTION ====================

        assert.equal(

            encodeCsvCell("=1+1"),

            "\"'=1+1\""
        )

        assert.equal(

            encodeCsvCell("@SUM(1,2)"),

            "\"'@SUM(1,2)\""
        )

        assert.equal(

            encodeCsvCell("  +123"),

            "\"'  +123\""
        )

        assert.equal(

            encodeCsvCell(-12.5),

            "-12.5"
        )

        assert.equal(

            encodeCsvCell('A "B", C'),

            '"A ""B"", C"'
        )

        assert.equal(

            encodeCsvCell(null),

            ""
        )

        const sampleCsv = buildCsv([

            [

                "driver",

                "123",

                "Driver, Test",

                "name",

                'Test "quoted"\nvalue'
            ]
        ])

        const parsed = parseCsv(

            sampleCsv.toString("utf8")
        )

        assert.equal(

            parsed[1][2],

            "Driver, Test"
        )

        assert.equal(

            parsed[1][4],

            'Test "quoted"\nvalue'
        )

        console.log(

            "[PASS] CSV encoding, UTF-8, escaping and formula injection protection"
        )

        await connect()

        assert.equal(

            mongoose.connection.name.toLowerCase(),

            "fleetos"
        )

        const adminA = await User.findOne({

            companyId: COMPANY_A,

            role: "company_admin",

            isActive: true
        })

        const driver = await User.findOne({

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

            if (await Company.exists({

                _id: candidate.companyId,

                isActive: true

            })) {

                adminB = candidate

                break
            }
        }

        assert.ok(adminA, "Company Admin A not found")

        assert.ok(adminB, "Company Admin B not found")

        assert.ok(driver, "Driver account not found")

        const tokenA = generateAccessToken(adminA)

        const tokenB = generateAccessToken(adminB)


// ==================== TEST 2: ALL REPORT TYPES ====================

        for (const type of REPORT_TYPES) {

            const response = await request(

                type,

                tokenA,

                200,

                "?format=csv"
            )

            verifyCsv(

                response,

                type,

                COMPANY_A
            )
        }

        console.log(

            "[PASS] All seven CSV report types and download headers"
        )


// ==================== TEST 3: REPORT MODES ====================

        const summary = await request(

            "fleet",

            tokenA,

            200,

            "?format=csv&scope=summary"
        )

        verifyCsv(

            summary,

            "fleet",

            COMPANY_A,

            "summary"
        )

        const page = await request(

            "drivers",

            tokenA,

            200,

            "?format=csv&scope=page&page=1&limit=1"
        )

        const pageRows = verifyCsv(

            page,

            "drivers",

            COMPANY_A,

            "page"
        )

        assert.ok(

            Number(

                getMetadata(

                    pageRows,

                    "detailRowsIncluded"
                )

            ) <= 1
        )

        const json = await request(

            "deliveries",

            tokenA,

            200,

            "?format=json"
        )

        const jsonReport = JSON.parse(

            json.body.toString("utf8")
        )

        assert.equal(jsonReport.success, true)

        assert.equal(

            jsonReport.report.companyId,

            COMPANY_A
        )

        await request(

            "invalid",

            tokenA,

            404
        )

        await request(

            "trips",

            tokenA,

            400,

            "?format=xlsx"
        )

        await request(

            "drivers",

            tokenA,

            400,

            "?format=csv&page=1"
        )

        await request(

            "trends",

            tokenA,

            400,

            "?scope=page"
        )

        console.log(

            "[PASS] JSON, summary, paginated exports and request validation"
        )


// ==================== TEST 4: SECURITY ====================

        await request(

            "overview",

            null,

            401
        )

        await request(

            "drivers",

            generateAccessToken(driver),

            403,

            "?format=csv"
        )

        const otherReport = await request(

            "drivers",

            tokenB,

            200,

            "?format=csv&scope=summary"
        )

        verifyCsv(

            otherReport,

            "drivers",

            adminB.companyId,

            "summary"
        )

        await request(

            "deliveries",

            tokenA,

            400,

            `?format=csv&companyId=${adminB.companyId}`
        )

        console.log(

            "[PASS] Report authentication, role restrictions and tenant isolation"
        )

        console.log(

            "\nAll 4 essential tests passed."
        )

    } catch (error) {

        console.error(

            "\n[FAIL]",

            error.message
        )

        process.exitCode = 1

    } finally {

        await mongoose.disconnect()
    }
}

runTests()