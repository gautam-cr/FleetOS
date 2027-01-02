require("dotenv").config()

const express = require("express")
const http = require("http")
const cookieparser = require("cookie-parser")
const helmet = require("helmet")
const cors = require("cors")
const mongoose = require("mongoose")

const { randomUUID } = require("node:crypto")

const {
    validateRuntimeEnvironment
} = require("./config/environment")

const {
    closeNetwork,
    createServerLifecycle
} = require("./utils/serverLifecycle")

const {
    createReadinessCheck
} = require("./utils/healthCheckUtils")

const {
    mountDocumentation
} = require("./docs/mountDocumentation")

const {
    isAllowedRequestOrigin
} = require("./utils/requestOriginUtils")

const createError = require("./utils/createError")

// ==================== CONFIGURATION ====================

let security
let shutdownTimeout

try {

    const runtime = validateRuntimeEnvironment()

    security = runtime.security

    shutdownTimeout = runtime.shutdownTimeout

    for (const warning of runtime.warnings) {
        console.warn(
            "Configuration warning:",
            warning
        )
    }

    console.log(
        "FleetOS environment configuration validated"
    )

} catch (error) {

    console.error(
        "Environment validation failed:",
        error.message
    )

    process.exit(1)
}

// ==================== DATABASE AND SOCKET ====================

const connect = require("./config/db")

const {
    initializeSocket
} = require("./config/socket")

// ==================== BACKGROUND WORKERS ====================

const {
    startNotificationWatcher,
    stopNotificationWatcher
} = require("./services/notificationWatcherServices")

const {
    startOperationalAlertWorker,
    stopOperationalAlertWorker
} = require("./services/operationalAlertServices")

const {
    startAlertMonitoringWorker,
    stopAlertMonitoringWorker
} = require("./services/alertMonitoringServices")

const {
    waitForPendingAuditWrites
} = require("./services/auditLogServices")

// ==================== MIDDLEWARE ====================

const {
    apiLimiter
} = require("./middleware/rateLimitMiddleware")

const {
    validateRequestTarget,
    validateRequestBody
} = require("./middleware/requestProtection")

const auditLogMiddleware =
    require("./middleware/auditLogMiddleware")

const sensitiveDataProtection =
    require("./middleware/sensitiveDataProtection")

const errorHandler =
    require("./middleware/errorHandler")

// ==================== APPLICATION ====================

const app = express()

const httpServer = http.createServer({
    headersTimeout: 15000,
    requestTimeout: 30000,
    keepAliveTimeout: 5000
}, app)

const port = security.port

let io = null
let startupPromise = null
let shutdownTask = null
let requestedExitCode = 0

app.disable("x-powered-by")
app.set("trust proxy", false)
app.set("query parser", "simple")

// ==================== STOP WORKERS ====================

const stopBackgroundWorkers = async () => {

    const producers = await Promise.allSettled([

        Promise.resolve().then(
            () => stopAlertMonitoringWorker()
        ),

        Promise.resolve().then(
            () => stopOperationalAlertWorker()
        )

    ])

    const watcher = await Promise.allSettled([

        Promise.resolve().then(
            () => stopNotificationWatcher()
        )

    ])

    const failed = [
        ...producers,
        ...watcher
    ].some(
        result => result.status === "rejected"
    )

    if (failed) {
        throw new Error(
            "One or more background workers failed to stop"
        )
    }
}

// ==================== SERVER LIFECYCLE ====================

const lifecycle = createServerLifecycle({

    waitForStartup: async () => {
        if (startupPromise) {
            await startupPromise.catch(() => {})
        }
    },

    closeNetwork: () =>
        closeNetwork(httpServer, io),

    stopWorkers: stopBackgroundWorkers,

    drainAuditWrites: waitForPendingAuditWrites,

    disconnectDatabase: () =>
        mongoose.disconnect(),

    timeoutMs: shutdownTimeout
})

// ==================== READINESS ====================

const checkReadiness = createReadinessCheck({

    isServerReady: lifecycle.isReady,

    isDatabaseConnected: () =>
        mongoose.connection.readyState === 1,

    pingDatabase: () =>
        mongoose.connection.db.command({
            ping: 1
        }),

    timeoutMs: 2000
})

// ==================== REQUEST IDENTIFICATION ====================

app.use((req, res, next) => {

    req.requestId = randomUUID()

    res.setHeader(
        "X-Request-ID",
        req.requestId
    )

    next()
})

// ==================== SHUTDOWN REQUEST GATE ====================

app.use("/api", (req, res, next) => {

    if (!lifecycle.isReady()) {

        res.setHeader(
            "Cache-Control",
            "no-store"
        )

        res.setHeader("Retry-After", "5")

        res.setHeader("Connection", "close")

        return res.status(503).json({
            success: false,
            message: "Service temporarily unavailable",
            requestId: req.requestId
        })
    }

    next()
})

// ==================== AUDIT AND DATA PROTECTION ====================

app.use("/api", auditLogMiddleware)

app.use("/api", sensitiveDataProtection)

// ==================== SECURITY ====================

app.use(helmet())

// ==================== SWAGGER DOCUMENTATION ====================

const documentationEnabled =
    mountDocumentation(app, security)

// ==================== CORS ====================

app.use(cors((req, callback) => {

    const origin = req.get("Origin")

    const options = {

        credentials: true,

        exposedHeaders: [
            "X-Request-ID",
            "Content-Disposition",
            "RateLimit",
            "RateLimit-Policy",
            "Retry-After"
        ]
    }

    if (!origin) {

        return callback(null, {
            ...options,
            origin: false
        })
    }

    if (isAllowedRequestOrigin(
        req,
        origin,
        security
    )) {

        return callback(null, {
            ...options,
            origin
        })
    }

    return callback(createError(
        "Origin is not allowed",
        403
    ))
}))

app.use("/api", (req, res, next) => {

    res.setHeader(
        "Cache-Control",
        "no-store"
    )

    next()
})

// ==================== RATE LIMITING ====================

app.use("/api", apiLimiter)

// ==================== REQUEST PROTECTION ====================

app.use("/api", validateRequestTarget)

app.use("/api", express.json({
    limit: security.jsonLimit,
    strict: true,
    inflate: false
}))

app.use("/api", express.raw({
    type: "application/x-www-form-urlencoded",
    limit: security.urlEncodedLimit,
    inflate: false
}))

app.use("/api", validateRequestBody)

app.use(cookieparser())

// ==================== HEALTH CHECKS ====================

app.get("/", (req, res) => {

    res.status(200).json({
        success: true,
        message: "FleetOS API is running"
    })
})

app.get("/health/live", (req, res) => {

    res.setHeader(
        "Cache-Control",
        "no-store"
    )

    res.status(200).json({
        success: true,
        status: "alive"
    })
})

app.get("/health/ready", async (req, res) => {

    res.setHeader(
        "Cache-Control",
        "no-store"
    )

    const ready = await checkReadiness()

    if (!ready) {

        res.setHeader(
            "Retry-After",
            "5"
        )

        return res.status(503).json({
            success: false,
            status: "not_ready"
        })
    }

    res.status(200).json({
        success: true,
        status: "ready"
    })
})

// ==================== API ROUTES ====================

app.use("/api/auth", require("./routes/authRoutes"))

app.use("/api/companies", require("./routes/companyRoutes"))

app.use("/api/users", require("./routes/userRoutes"))

app.use("/api/drivers", require("./routes/driverRoutes"))

app.use("/api/vehicles", require("./routes/vehicleRoutes"))

app.use("/api/deliveries", require("./routes/deliveryRoutes"))

app.use("/api/trips", require("./routes/tripRoutes"))

app.use("/api/gps", require("./routes/gpsRoutes"))

app.use("/api/routes", require("./routes/tripRouteRoutes"))

app.use("/api/notifications", require("./routes/notificationRoutes"))

app.use("/api/alerts", require("./routes/alertRoutes"))

app.use("/api/analytics", require("./routes/analyticsRoutes"))

app.use("/api/audit-logs", require("./routes/auditLogRoutes"))

// ==================== NOT FOUND ====================

app.use((req, res, next) => {

    next(createError(
        "API endpoint not found",
        404
    ))
})

// ==================== ERROR HANDLER ====================

app.use(errorHandler)

// ==================== GRACEFUL SHUTDOWN ====================

const requestShutdown = (
    reason,
    exitCode = 0
) => {

    requestedExitCode = Math.max(
        requestedExitCode,
        exitCode
    )

    if (shutdownTask) {
        return shutdownTask
    }

    shutdownTask = lifecycle.shutdown(reason)

        .then(result => {

            if (result.timedOut) {

                console.error(
                    "FleetOS shutdown deadline exceeded"
                )

                httpServer.closeAllConnections?.()

                process.exit(1)

                return
            }

            if (!result.ok) {

                requestedExitCode = 1

                console.error(
                    "FleetOS shutdown completed with errors"
                )

            } else {

                console.log(
                    "FleetOS graceful shutdown completed"
                )
            }

            process.exitCode = requestedExitCode

            const watchdog = setTimeout(() => {

                console.error(
                    "Forcing exit because active handles remain"
                )

                process.exit(
                    requestedExitCode || 1
                )

            }, 1000)

            watchdog.unref()
        })

        .catch(() => {

            console.error(
                "Unexpected shutdown failure"
            )

            process.exit(1)
        })

    return shutdownTask
}

// ==================== PROCESS SIGNALS ====================

process.on("SIGINT", () => {
    requestShutdown("SIGINT")
})

process.on("SIGTERM", () => {
    requestShutdown("SIGTERM")
})

if (process.platform === "win32") {

    process.on("SIGBREAK", () => {
        requestShutdown("SIGBREAK")
    })
}

// ==================== START SERVER ====================

const startServer = async () => {

    await connect()

    if (lifecycle.isStopping()) {
        return
    }

    io = initializeSocket(httpServer)

    startNotificationWatcher()

    await startOperationalAlertWorker()

    if (lifecycle.isStopping()) {
        return
    }

    startAlertMonitoringWorker()

    await new Promise((resolve, reject) => {

        httpServer.once("error", reject)

        httpServer.listen(port, () => {

            httpServer.removeListener(
                "error",
                reject
            )

            resolve()
        })
    })

    if (!lifecycle.markReady()) {
        return
    }

    httpServer.on("error", () => {

        console.error(
            "HTTP server encountered an error"
        )

        requestShutdown(
            "HTTP_SERVER_ERROR",
            1
        )
    })

    console.log("Server running on port " + port)

    console.log(
        "Environment:",
        security.nodeEnv
    )

    console.log("FleetOS security baseline enabled")
    console.log("FleetOS API rate limiting enabled")
    console.log("FleetOS request protection enabled")
    console.log("FleetOS audit logging enabled")
    console.log("FleetOS audit history API enabled")
    console.log("FleetOS sensitive data protection enabled")
    console.log("FleetOS health checks enabled")
    console.log("FleetOS graceful shutdown enabled")

    if (documentationEnabled) {

        console.log(
            `FleetOS Swagger UI: http://localhost:${port}/docs/`
        )

        console.log(
            `FleetOS OpenAPI JSON: http://localhost:${port}/openapi.json`
        )

    } else {

        console.log(
            "FleetOS Swagger documentation disabled"
        )
    }

    console.log("FleetOS real-time server is ready")
}

startupPromise = startServer()

startupPromise.catch(error => {

    console.error(
        "FleetOS startup failed:",
        error.name
    )

    requestShutdown(
        "STARTUP_FAILURE",
        1
    )
})
