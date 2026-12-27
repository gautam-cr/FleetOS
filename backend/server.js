
require("dotenv").config()

const express = require("express")

const cookieparser = require("cookie-parser")

const helmet = require("helmet")

const cors = require("cors")

const connect = require("./config/db")

const errorHandler = require(
    "./middleware/errorHandler"
)


const app = express()

const port = process.env.PORT || 5000


// ==================== DATABASE CONNECTION ====================

connect()


// ==================== MIDDLEWARE ====================

app.use(helmet())

app.use(cors())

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


// ==================== ERROR HANDLER ====================

app.use(errorHandler)


// ==================== START SERVER ====================

app.listen(port, () => {

    console.log(
        "Server running on port " + port
    )
})
