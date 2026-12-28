const express = require("express")

const router = express.Router()

const validate = require("../middleware/validateToken")

const verifyAccount = require("../middleware/verifyAccount")

const authorizeRoles = require("../middleware/authorizeRoles")

const tenantIsolation = require("../middleware/tenantIsolation")

const {
    gpsLimiter
} = require("../middleware/rateLimitMiddleware")

const {

    recordGPSLocation,

    getLatestVehicleLocation,

    getVehicleLocationHistory,

    getDriverTripLocation,

    getCustomerDeliveryLocation

} = require("../controllers/gpsController")

// ==================== RECORD GPS LOCATION ====================

router.post(

    "/location",

    validate,

    verifyAccount,

    authorizeRoles("driver"),

    tenantIsolation,

    gpsLimiter,

    recordGPSLocation

)

// ==================== DRIVER LIVE TRACKING ====================

router.get(

    "/me/trip/latest",

    validate,

    verifyAccount,

    authorizeRoles("driver"),

    tenantIsolation,

    getDriverTripLocation

)

// ==================== CUSTOMER LIVE TRACKING ====================

router.get(

    "/me/deliveries/:deliveryId/latest",

    validate,

    verifyAccount,

    authorizeRoles("customer"),

    tenantIsolation,

    getCustomerDeliveryLocation

)

// ==================== LATEST VEHICLE LOCATION ====================

router.get(

    "/vehicles/:vehicleId/latest",

    validate,

    verifyAccount,

    authorizeRoles(
        "company_admin",
        "dispatcher"
    ),

    tenantIsolation,

    getLatestVehicleLocation

)

// ==================== VEHICLE LOCATION HISTORY ====================

router.get(

    "/vehicles/:vehicleId/history",

    validate,

    verifyAccount,

    authorizeRoles(
        "company_admin",
        "dispatcher"
    ),

    tenantIsolation,

    getVehicleLocationHistory

)

module.exports = router