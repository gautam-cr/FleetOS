const {
    getSecurityConfig
} = require("./security")

const {
    getShutdownTimeout
} = require("../utils/serverLifecycle")


// ==================== CONSTANTS ====================

// Node.js timer maximum expressed in whole seconds.

const MAX_TIMER_SECONDS = 2147483


// ==================== DATABASE CONFIGURATION ====================

const validateDatabaseURI = uri => {

    if (

        typeof uri !== "string" ||

        uri !== uri.trim() ||

        !/^mongodb(?:\+srv)?:\/\/[^/?#\s]+(?:[/?][^\s]*)?$/
            .test(uri)
    ) {

        throw new Error(

            "CONNECTION_STRING must be a valid MongoDB connection URI"
        )
    }
}


// ==================== BOOLEAN CONFIGURATION ====================

const readBoolean = (
    env,
    name,
    fallback
) => {

    const value = env[name]

    if (value === undefined) {

        return fallback
    }

    if (!["true", "false"].includes(value)) {

        throw new Error(

            `${name} must be true or false`
        )
    }

    return value === "true"
}


// ==================== TIMER CONFIGURATION ====================

const readInterval = (
    env,
    name,
    fallback
) => {

    const value = env[name]

    if (value === undefined) {

        return fallback
    }

    if (

        typeof value !== "string" ||

        !/^[1-9]\d*$/.test(value)
    ) {

        throw new Error(

            `${name} must be a positive integer`
        )
    }

    const number = Number(value)

    if (

        !Number.isSafeInteger(number) ||

        number > MAX_TIMER_SECONDS
    ) {

        throw new Error(

            `${name} exceeds the supported timer range`
        )
    }

    return number
}


// ==================== DATE CONFIGURATION ====================

const readCutoff = (
    value,
    name,
    now
) => {

    // Accept a calendar date or ISO timestamp
    // containing an explicit timezone.

    const datePattern =
        /^\d{4}-\d{2}-\d{2}(?:T(?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d(?:\.\d{1,3})?)?(?:Z|[+-](?:[01]\d|2[0-3]):[0-5]\d))?$/

    if (

        typeof value !== "string" ||

        !datePattern.test(value)
    ) {

        throw new Error(

            `${name} requires an ISO date or timestamp with timezone`
        )
    }

    const calendarDate = new Date(

        `${value.slice(0, 10)}T00:00:00.000Z`
    )

    if (

        Number.isNaN(calendarDate.getTime()) ||

        calendarDate.toISOString().slice(0, 10) !==
        value.slice(0, 10)
    ) {

        throw new Error(

            `Invalid calendar date in ${name}`
        )
    }

    const date = new Date(value)

    if (

        !Number.isFinite(date.getTime()) ||

        date > now
    ) {

        throw new Error(

            `${name} must be a valid date that is not in the future`
        )
    }

    return date.toISOString()
}


// ==================== CORE CONFIGURATION ====================

const getCoreRuntimeConfig = (
    env = process.env,
    now = new Date()
) => {

    // Reuse the existing Phase 14 security settings.

    const security = getSecurityConfig(env)

    const shutdownTimeout =
        getShutdownTimeout(env)

    validateDatabaseURI(
        env.CONNECTION_STRING
    )

    const operationalAlertsStartAt = readCutoff(

        env.OPERATIONAL_ALERTS_START_AT,

        "OPERATIONAL_ALERTS_START_AT",

        now
    )

    const alertMonitorEnabled = readBoolean(

        env,

        "ALERT_MONITOR_ENABLED",

        false
    )

    let alertMonitoringStartAt = null

    if (alertMonitorEnabled) {

        alertMonitoringStartAt = readCutoff(

            env.ALERT_MONITORING_START_AT,

            "ALERT_MONITORING_START_AT",

            now
        )
    }

    const alertMonitorInterval = readInterval(

        env,

        "ALERT_MONITOR_INTERVAL_SECONDS",

        60
    )

    const alertExpiryInterval = readInterval(

        env,

        "ALERT_EXPIRY_SCAN_INTERVAL_SECONDS",

        3600
    )

    // Require an intentional routing provider
    // selection in production.

    if (

        security.isProduction &&

        !env.OSRM_BASE_URL
    ) {

        throw new Error(

            "OSRM_BASE_URL must be explicitly configured in production"
        )
    }

    return Object.freeze({

        security,

        shutdownTimeout,

        operationalAlertsStartAt,

        alertMonitorEnabled,

        alertMonitoringStartAt,

        alertMonitorInterval,

        alertExpiryInterval
    })
}


// ==================== COMPLETE STARTUP VALIDATION ====================

const validateRuntimeEnvironment = () => {

    const runtime =
        getCoreRuntimeConfig()

    // Reuse the existing module-level validators.
    // No duplicate routing or GPS configuration logic.

    const routing = require("./routing")

    require("./geofence")

    require("./routeDeviation")

    require("../utils/trackingReliabilityUtils")

    const warnings = [

        ...runtime.security.warnings
    ]

    if (runtime.security.isProduction) {

        const routingURL =
            new URL(routing.baseUrl)

        if (

            routingURL.hostname ===
            "router.project-osrm.org"
        ) {

            warnings.push(

                "Public OSRM demonstration server is configured. Use an appropriate production routing service before processing real fleet data."

            )
        }

        if (routingURL.protocol !== "https:") {

            warnings.push(

                "OSRM is using HTTP. Ensure the routing service is on a trusted private network."

            )
        }

        if (!runtime.alertMonitorEnabled) {

            warnings.push(

                "Automated alert monitoring is disabled in production."

            )
        }
    }

    return Object.freeze({

        ...runtime,

        warnings: Object.freeze(warnings)
    })
}


// ==================== EXPORTS ====================

module.exports = {

    getCoreRuntimeConfig,

    validateRuntimeEnvironment
}