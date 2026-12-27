const express = require("express")

const router = express.Router()

const validate = require(
    "../middleware/validateToken"
)

const verifyAccount = require(
    "../middleware/verifyAccount"
)

const authorizeRoles = require(
    "../middleware/authorizeRoles"
)

const tenantIsolation = require(
    "../middleware/tenantIsolation"
)

const {

    generateTripRoute,

    getCurrentTripRoute,

    getTripRouteHistory

} = require(
    "../controllers/tripRouteController"
)

const {

    getTripETA

} = require(
    "../controllers/etaController"
)

const {

    getTripGeofences

} = require(
    "../controllers/geofenceController"
)

const {

    getRouteDeviation

} = require(
    "../controllers/routeDeviationController"
)

// ==================== GENERATE ROUTE ====================

router.post(

    "/trips/:tripId/generate",

    validate,

    verifyAccount,

    authorizeRoles(
        "company_admin",
        "dispatcher"
    ),

    tenantIsolation,

    generateTripRoute
)

// ==================== CURRENT ROUTE ====================

router.get(

    "/trips/:tripId/current",

    validate,

    verifyAccount,

    authorizeRoles(
        "company_admin",
        "dispatcher"
    ),

    tenantIsolation,

    getCurrentTripRoute
)

// ==================== ROUTE HISTORY ====================

router.get(

    "/trips/:tripId/history",

    validate,

    verifyAccount,

    authorizeRoles(
        "company_admin",
        "dispatcher"
    ),

    tenantIsolation,

    getTripRouteHistory
)

// ==================== DYNAMIC ETA ====================

router.get(

    "/trips/:tripId/eta",

    validate,

    verifyAccount,

    authorizeRoles(
        "company_admin",
        "dispatcher"
    ),

    tenantIsolation,

    getTripETA
)

// ==================== GEOFENCE DETECTION ====================

router.get(

    "/trips/:tripId/geofences",

    validate,

    verifyAccount,

    authorizeRoles(
        "company_admin",
        "dispatcher"
    ),

    tenantIsolation,

    getTripGeofences
)

// ==================== ROUTE DEVIATION ====================

router.get(

    "/trips/:tripId/deviation",

    validate,

    verifyAccount,

    authorizeRoles(
        "company_admin",
        "dispatcher"
    ),

    tenantIsolation,

    getRouteDeviation
)

module.exports = router