require("dotenv").config()

const assert = require("node:assert/strict")
const fs = require("node:fs")
const path = require("node:path")
const vm = require("node:vm")

const {
    createRequire,
    wrap
} = require("node:module")

const ROOT = path.resolve(__dirname, "..")

const BASE_URL =
    `http://localhost:${process.env.PORT || 5000}`

let passed = 0


// ==================== TEST REPORTING ====================

const pass = message => {

    passed++

    console.log(`[PASS] ${message}`)
}


// ==================== SOURCE FILE DISCOVERY ====================

const getJavaScriptFiles = directory => {

    const files = []

    for (const entry of fs.readdirSync(directory, {

        withFileTypes: true

    })) {

        const fullPath =
            path.join(directory, entry.name)

        if (entry.isDirectory()) {

            files.push(
                ...getJavaScriptFiles(fullPath)
            )

        } else if (entry.name.endsWith(".js")) {

            files.push(fullPath)
        }
    }

    return files
}


// ==================== TEST 1 ====================
// Source syntax and module resolution

const checkSourceFiles = () => {

    const directories = [

        "config",
        "controllers",
        "middleware",
        "models",
        "routes",
        "services",
        "utils"
    ]

    const files = [

        path.join(ROOT, "server.js"),

        ...directories.flatMap(directory =>

            getJavaScriptFiles(
                path.join(ROOT, directory)
            )
        )
    ]

    for (const file of files) {

        const source =
            fs.readFileSync(file, "utf8")

        const relativePath =
            path.relative(ROOT, file)

        // Parse the CommonJS source without executing it.

        new vm.Script(

            wrap(source),

            {
                filename: relativePath
            }
        )

        const localRequire =
            createRequire(file)

        const imports = source.matchAll(

            /\brequire\(\s*(['"])([^'"\r\n]+)\1\s*\)/g
        )

        for (const match of imports) {

            try {

                localRequire.resolve(match[2])

            } catch {

                throw new Error(

                    `Unresolved import in ${relativePath}: ${match[2]}`
                )
            }
        }
    }

    console.log(
        `Source files checked: ${files.length}`
    )

    pass(
        "Source syntax and module resolution"
    )
}


// ==================== TEST 2 ====================
// Package and model configuration

const checkConfiguration = () => {

    const packageJson = require("../package.json")

    const User = require("../models/userModel")

    const Company = require("../models/companyModel")

    assert.equal(

        packageJson.name,

        "fleetos-backend"
    )

    assert.equal(

        packageJson.main,

        "server.js"
    )

    assert.equal(
        packageJson.private,
        true
    )

    assert.equal(

        packageJson.scripts.start,

        "node server.js"
    )

    assert.equal(

        packageJson.scripts.dev,

        "node --watch server.js"
    )

    assert.ok(
        packageJson.dependencies.mongoose
    )

    assert.ok(
        !packageJson.dependencies.mongoos
    )

    for (const model of [User, Company]) {

        assert.equal(

            model.schema.options.timestamps,

            true
        )

        assert.ok(
            model.schema.path("createdAt")
        )

        assert.ok(
            model.schema.path("updatedAt")
        )
    }

    assert.equal(

        User.schema.path("password").options.select,

        false
    )

    pass(
        "Package metadata, model timestamps and password protection"
    )
}


// ==================== TEST 3 ====================
// API inventory and health

const checkAPIInventory = async () => {

    const expectedRoutes = {

        authRoutes: 5,

        companyRoutes: 6,

        userRoutes: 7,

        driverRoutes: 9,

        vehicleRoutes: 9,

        deliveryRoutes: 11,

        tripRoutes: 14,

        gpsRoutes: 5,

        tripRouteRoutes: 6,

        notificationRoutes: 4,

        alertRoutes: 4,

        analyticsRoutes: 8,

        platformAnalyticsRoutes: 3,

        auditLogRoutes: 4
    }

    let totalOperations = 0

    for (const [filename, expectedCount] of

        Object.entries(expectedRoutes)
    ) {

        const source = fs.readFileSync(

            path.join(
                ROOT,
                "routes",
                `${filename}.js`
            ),

            "utf8"
        )

        const operations = [

            ...source.matchAll(

                /router\.(get|post|put|patch|delete|head|options)\s*\(/g
            )
        ].length

        assert.equal(

            operations,

            expectedCount,

            `Unexpected route count in ${filename}`
        )

        totalOperations += operations
    }

    assert.equal(
        totalOperations,
        95
    )

    const serverSource = fs.readFileSync(

        path.join(ROOT, "server.js"),

        "utf8"
    )

    const mountedModules = [

        ...serverSource.matchAll(

            /app\.use\(\s*"\/api\/[^"]+",\s*require\("\.\/routes\/[^"]+"\)\s*\)/g
        )
    ]

    assert.equal(
        mountedModules.length,
        13
    )

    console.log(
        `Mounted API modules: ${mountedModules.length}`
    )

    console.log(
        `REST API operations: ${totalOperations}`
    )

    const live = await fetch(

        `${BASE_URL}/health/live`,

        {
            signal: AbortSignal.timeout(5000)
        }
    )

    assert.equal(live.status, 200)

    const ready = await fetch(

        `${BASE_URL}/health/ready`,

        {
            signal: AbortSignal.timeout(5000)
        }
    )

    assert.equal(ready.status, 200)

    assert.equal(
        (await ready.json()).status,
        "ready"
    )

    pass(
        "API inventory, route registration and server readiness"
    )
}


// ==================== RUN TESTS ====================

const run = async () => {

    try {

        checkSourceFiles()

        checkConfiguration()

        await checkAPIInventory()

        console.log(

            `\nAll ${passed} Phase 15.1 architecture checks passed`
        )

    } catch (error) {

        console.error(
            "\n[FAIL]",
            error.message
        )

        process.exitCode = 1
    }
}

run()