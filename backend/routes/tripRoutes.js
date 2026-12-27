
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

    validateDispatch,

    createTrip,

    getAllTrips,

    getTripById,

    startTrip,

    pickupDelivery,

    arriveDelivery,

    completeDelivery,

    completeTrip,

    cancelTrip,

    failTrip,

    getMyTrips,

    getMyTripById,

    getMyActiveTrip

} = require("../controllers/tripController")


// ==================== VALIDATE DISPATCH ====================

router.post(

    "/validate-dispatch",

    validate,

    verifyAccount,

    authorizeRoles(
        "company_admin",
        "dispatcher"
    ),

    tenantIsolation,

    validateDispatch
)


// ==================== CREATE TRIP ====================

router.post(

    "/",

    validate,

    verifyAccount,

    authorizeRoles(
        "company_admin",
        "dispatcher"
    ),

    tenantIsolation,

    createTrip
)


// ==================== GET ALL TRIPS ====================

router.get(

    "/",

    validate,

    verifyAccount,

    authorizeRoles(
        "company_admin",
        "dispatcher"
    ),

    tenantIsolation,

    getAllTrips
)


// ==================== GET MY TRIPS ====================

router.get(

    "/me",

    validate,

    verifyAccount,

    authorizeRoles("driver"),

    tenantIsolation,

    getMyTrips
)


// ==================== GET MY ACTIVE TRIP ====================

router.get(

    "/me/active",

    validate,

    verifyAccount,

    authorizeRoles("driver"),

    tenantIsolation,

    getMyActiveTrip
)


// ==================== GET MY TRIP BY ID ====================

router.get(

    "/me/:id",

    validate,

    verifyAccount,

    authorizeRoles("driver"),

    tenantIsolation,

    getMyTripById
)


// ==================== START TRIP ====================

router.patch(

    "/:id/start",

    validate,

    verifyAccount,

    authorizeRoles(
        "company_admin",
        "dispatcher",
        "driver"
    ),

    tenantIsolation,

    startTrip
)


// ==================== PICKUP DELIVERY ====================

router.patch(

    "/:id/deliveries/:deliveryId/pickup",

    validate,

    verifyAccount,

    authorizeRoles(
        "company_admin",
        "dispatcher",
        "driver"
    ),

    tenantIsolation,

    pickupDelivery
)


// ==================== ARRIVE DELIVERY ====================

router.patch(

    "/:id/deliveries/:deliveryId/arrive",

    validate,

    verifyAccount,

    authorizeRoles(
        "company_admin",
        "dispatcher",
        "driver"
    ),

    tenantIsolation,

    arriveDelivery
)


// ==================== COMPLETE DELIVERY ====================

router.patch(

    "/:id/deliveries/:deliveryId/complete",

    validate,

    verifyAccount,

    authorizeRoles(
        "company_admin",
        "dispatcher",
        "driver"
    ),

    tenantIsolation,

    completeDelivery
)


// ==================== COMPLETE TRIP ====================

router.patch(

    "/:id/complete",

    validate,

    verifyAccount,

    authorizeRoles(
        "company_admin",
        "dispatcher",
        "driver"
    ),

    tenantIsolation,

    completeTrip
)


// ==================== CANCEL TRIP ====================

router.patch(

    "/:id/cancel",

    validate,

    verifyAccount,

    authorizeRoles(
        "company_admin",
        "dispatcher"
    ),

    tenantIsolation,

    cancelTrip
)


// ==================== FAIL TRIP ====================

router.patch(

    "/:id/fail",

    validate,

    verifyAccount,

    authorizeRoles(
        "company_admin",
        "dispatcher"
    ),

    tenantIsolation,

    failTrip
)


// ==================== GET TRIP BY ID ====================

router.get(

    "/:id",

    validate,

    verifyAccount,

    authorizeRoles(
        "company_admin",
        "dispatcher"
    ),

    tenantIsolation,

    getTripById
)


// ==================== EXPORT ====================

module.exports = router
