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


// ==================== AUTHENTICATION ====================

app.use(
    "/api/auth",
    require("./routes/authRoutes")
)


// ==================== COMPANY MANAGEMENT ====================

app.use(
    "/api/companies",
    require("./routes/companyRoutes")
)


// ==================== EMPLOYEE MANAGEMENT ====================

app.use(
    "/api/users",
    require("./routes/userRoutes")
)


// ==================== DRIVER MANAGEMENT ====================

app.use(
    "/api/drivers",
    require("./routes/driverRoutes")
)


// ==================== VEHICLE MANAGEMENT ====================

app.use(
    "/api/vehicles",
    require("./routes/vehicleRoutes")
)


// ==================== DELIVERY MANAGEMENT ====================

app.use(
    "/api/deliveries",
    require("./routes/deliveryRoutes")
)


// ==================== TRIP MANAGEMENT ====================

app.use(
    "/api/trips",
    require("./routes/tripRoutes")
)


// ==================== GPS TRACKING ====================

app.use(
    "/api/gps",
    require("./routes/gpsRoutes")
)


// ==================== ROUTING AND OPTIMIZATION ====================

app.use(
    "/api/routes",
    require("./routes/tripRouteRoutes")
)


// ==================== NOTIFICATIONS ====================

app.use(
    "/api/notifications",
    require("./routes/notificationRoutes")
)


// ==================== ALERT MANAGEMENT ====================

app.use(
    "/api/alerts",
    require("./routes/alertRoutes")
)


// ==================== ERROR HANDLER ====================

app.use(errorHandler)


// ==================== START SERVER ====================

const startServer = async () => {

    try {

        // Connect MongoDB

        await connect()


        // Initialize Socket.IO

        initializeSocket(httpServer)


        // Start notification change stream

        startNotificationWatcher()


        // Start route event operational alert worker

        await startOperationalAlertWorker()


        // Start automated monitoring worker

        startAlertMonitoringWorker()


        // Start shared HTTP server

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


        // Stop automated monitoring

        await Promise.resolve()
            .then(() => stopAlertMonitoringWorker())
            .catch(() => {})


        // Stop operational alert worker

        await Promise.resolve()
            .then(() => stopOperationalAlertWorker())
            .catch(() => {})


        // Stop notification watcher

        await Promise.resolve()
            .then(() => stopNotificationWatcher())
            .catch(() => {})


        // Disconnect MongoDB

        await mongoose.disconnect()
            .catch(() => {})

        process.exit(1)
    }
}


startServer()