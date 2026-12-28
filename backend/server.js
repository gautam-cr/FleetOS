require("dotenv").config()

const express = require("express")
const http = require("http")
const cookieparser = require("cookie-parser")
const helmet = require("helmet")
const cors = require("cors")
const mongoose = require("mongoose")

const connect = require("./config/db")

const {
    initializeSocket
} = require("./config/socket")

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

const errorHandler = require("./middleware/errorHandler")

const app = express()

const httpServer = http.createServer(app)

const port = process.env.PORT || 5000


// ==================== MIDDLEWARE ====================

app.use(helmet())

app.use(cors({

    origin:
        process.env.CLIENT_ORIGIN ||
        "http://localhost:5173",

    credentials: true
}))

app.use(express.json())

app.use(express.urlencoded({
    extended: true
}))

app.use(cookieparser())


// ==================== HEALTH CHECK ====================

app.get("/", (req, res) => {

    res.status(200).json({

        success: true,

        message: "FleetOS API is running"
    })
})


// ==================== API ROUTES ====================

app.use(
    "/api/auth",
    require("./routes/authRoutes")
)

app.use(
    "/api/companies",
    require("./routes/companyRoutes")
)

app.use(
    "/api/users",
    require("./routes/userRoutes")
)

app.use(
    "/api/drivers",
    require("./routes/driverRoutes")
)

app.use(
    "/api/vehicles",
    require("./routes/vehicleRoutes")
)

app.use(
    "/api/deliveries",
    require("./routes/deliveryRoutes")
)

app.use(
    "/api/trips",
    require("./routes/tripRoutes")
)

app.use(
    "/api/gps",
    require("./routes/gpsRoutes")
)

app.use(
    "/api/routes",
    require("./routes/tripRouteRoutes")
)

app.use(
    "/api/notifications",
    require("./routes/notificationRoutes")
)

app.use(
    "/api/alerts",
    require("./routes/alertRoutes")
)


// ==================== ANALYTICS ====================

app.use(
    "/api/analytics",
    require("./routes/analyticsRoutes")
)


// ==================== ERROR HANDLER ====================

app.use(errorHandler)


// ==================== START SERVER ====================

const startServer = async () => {

    try {

        await connect()

        initializeSocket(httpServer)

        startNotificationWatcher()

        await startOperationalAlertWorker()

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

        console.log(
            "Server running on port " + port
        )

        console.log(
            "FleetOS real-time server is ready"
        )

    } catch (error) {

        console.error(

            "FleetOS startup failed:",

            error.message
        )

        await Promise.resolve()
            .then(() => stopAlertMonitoringWorker())
            .catch(() => {})

        await Promise.resolve()
            .then(() => stopOperationalAlertWorker())
            .catch(() => {})

        await Promise.resolve()
            .then(() => stopNotificationWatcher())
            .catch(() => {})

        await mongoose.disconnect()
            .catch(() => {})

        process.exit(1)
    }
}

startServer()