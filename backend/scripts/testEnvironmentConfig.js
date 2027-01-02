const dotenv = require("dotenv")

dotenv.config()

const assert = require("node:assert/strict")
const fs = require("node:fs")
const path = require("node:path")

const {
    spawnSync
} = require("node:child_process")

const {
    getCoreRuntimeConfig,
    validateRuntimeEnvironment
} = require("../config/environment")

const ROOT = path.resolve(__dirname, "..")

let passed = 0


// ==================== TEST REPORTING ====================

const pass = message => {

    passed++

    console.log(`[PASS] ${message}`)
}


// ==================== TEST CONFIGURATION ====================

const example = dotenv.parse(

    fs.readFileSync(

        path.join(ROOT, ".env.example")
    )
)

const now = new Date()

const yesterday = new Date(

    now.getTime() - 86400000

).toISOString()

const valid = {

    ...example,

    NODE_ENV: "development",

    ACCESS_TOKEN_SECRET: "a".repeat(64),

    REFRESH_TOKEN_SECRET: "b".repeat(64),

    OPERATIONAL_ALERTS_START_AT: yesterday,

    ALERT_MONITOR_ENABLED: "true",

    ALERT_MONITORING_START_AT: yesterday
}


// ==================== CHILD PROCESS VALIDATION ====================

const checkModuleConfiguration = (
    overrides = {}
) => {

    return spawnSync(

        process.execPath,

        [

            "-e",

            `
            try {
                require("./config/environment")
                    .validateRuntimeEnvironment()

                console.log("Configuration valid")

            } catch (error) {
                console.error(error.message)
                process.exitCode = 1
            }
            `
        ],

        {

            cwd: ROOT,

            env: {

                ...process.env,

                ...valid,

                ...overrides
            },

            encoding: "utf8",

            timeout: 10000
        }
    )
}


// ==================== TEST 1 ====================
// Existing environment and safe template

const testCurrentEnvironment = () => {

    const runtime =
        validateRuntimeEnvironment()

    assert.ok(runtime.security)

    assert.ok(runtime.shutdownTimeout >= 5000)

    assert.equal(

        example.ACCESS_TOKEN_SECRET,

        ""
    )

    assert.equal(

        example.REFRESH_TOKEN_SECRET,

        ""
    )

    assert.equal(

        example.OPERATIONAL_ALERTS_START_AT,

        ""
    )

    pass(
        "Current environment and safe environment template"
    )
}


// ==================== TEST 2 ====================
// Invalid core configuration

const testCoreValidation = () => {

    const config = getCoreRuntimeConfig(valid, now)

    assert.equal(

        config.alertMonitorEnabled,

        true
    )

    assert.equal(

        config.shutdownTimeout,

        30000
    )

    const invalidCases = [

        {

            PORT: "99999"
        },

        {

            CONNECTION_STRING: "invalid"
        },

        {

            ACCESS_TOKEN_SECRET: ""
        },

        {

            REFRESH_TOKEN_SECRET:
                valid.ACCESS_TOKEN_SECRET
        },

        {

            ALERT_MONITOR_ENABLED: "yes"
        },

        {

            ALERT_MONITOR_INTERVAL_SECONDS: "-1"
        },

        {

            ALERT_EXPIRY_SCAN_INTERVAL_SECONDS:
                "999999999"
        },

        {

            OPERATIONAL_ALERTS_START_AT: ""
        },

        {

            OPERATIONAL_ALERTS_START_AT:
                "2026-02-30"
        },

        {

            ALERT_MONITORING_START_AT: ""
        },

        {

            OPERATIONAL_ALERTS_START_AT:

                new Date(

                    now.getTime() + 86400000

                ).toISOString()
        },

        {

            SHUTDOWN_TIMEOUT_MS: "100"
        }
    ]

    for (const invalid of invalidCases) {

        assert.throws(() =>

            getCoreRuntimeConfig(

                {

                    ...valid,

                    ...invalid
                },

                now
            )
        )
    }

    pass(
        "Database, JWT, alert dates, intervals and shutdown validation"
    )
}


// ==================== TEST 3 ====================
// Routing and tracking configuration

const testOperationalConfiguration = () => {

    const success = checkModuleConfiguration()

    assert.equal(

        success.status,

        0,

        success.stderr
    )

    const invalidCases = [

        {

            OSRM_MAX_WAYPOINTS: "1"
        },

        {

            OSRM_TIMEOUT_MS: "999999"
        },

        {

            OSRM_PROFILE: "invalid"
        },

        {

            GPS_LIVE_THRESHOLD_SECONDS: "30",

            GPS_STALE_THRESHOLD_SECONDS: "10"
        },

        {

            GEOFENCE_PICKUP_RADIUS_METERS: "20",

            GEOFENCE_MAX_ACCURACY_METERS: "50"
        },

        {

            ROUTE_ON_THRESHOLD_METERS: "300",

            ROUTE_OFF_THRESHOLD_METERS: "200"
        },

        {

            ROUTE_DEVIATION_CONFIRMATION_READINGS: "1"
        }
    ]

    for (const invalid of invalidCases) {

        const result =
            checkModuleConfiguration(invalid)

        assert.equal(

            result.status,

            1,

            "Invalid operational configuration was accepted"
        )

        assert.ok(

            result.stderr.trim().length > 0
        )
    }

    pass(
        "OSRM, GPS, geofence and route deviation validation"
    )
}


// ==================== TEST 4 ====================
// Production configuration

const testProductionConfiguration = () => {

    const production = {

        ...valid,

        NODE_ENV: "production",

        CLIENT_ORIGIN:

            "https://fleetos.example.test",

        OSRM_BASE_URL:

            "https://routing.example.test"
    }

    const config =
        getCoreRuntimeConfig(production, now)

    assert.equal(

        config.security.isProduction,

        true
    )

    assert.throws(() =>

        getCoreRuntimeConfig({

            ...production,

            CLIENT_ORIGIN:

                "http://localhost:5173"

        }, now)
    )

    assert.throws(() =>

        getCoreRuntimeConfig({

            ...production,

            ACCESS_TOKEN_SECRET: "short"

        }, now)
    )

    assert.throws(() =>

        getCoreRuntimeConfig({

            ...production,

            OSRM_BASE_URL: ""

        }, now)
    )

    pass(
        "Production HTTPS origin, secret length and routing configuration"
    )
}


// ==================== RUN TESTS ====================

try {

    testCurrentEnvironment()

    testCoreValidation()

    testOperationalConfiguration()

    testProductionConfiguration()

    console.log(

        `\nAll ${passed} Phase 15.2 environment tests passed`
    )

} catch (error) {

    console.error(

        "\n[FAIL]",

        error.message
    )

    process.exitCode = 1
}