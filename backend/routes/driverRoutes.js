
const express = require("express")
const router = express.Router()

const validate = require("../middleware/validateToken")
const verifyAccount = require("../middleware/verifyAccount")
const authorizeRoles = require("../middleware/authorizeRoles")
const tenantIsolation = require("../middleware/tenantIsolation")

const {
    createDriver,
    getAllDrivers,
    getDriverById,
    updateDriver,
    updateDriverLicense,
    getDriverLicense,
    updateDriverAvailability,
    getOwnDriverProfile,
    updateOwnDriverAvailability
} = require("../controllers/driverController")


// ==================== CREATE DRIVER ====================

router.post(
    "/",
    validate,
    verifyAccount,
    authorizeRoles("company_admin"),
    tenantIsolation,
    createDriver
)


// ==================== GET ALL DRIVERS ====================

router.get(
    "/",
    validate,
    verifyAccount,
    authorizeRoles("company_admin", "dispatcher"),
    tenantIsolation,
    getAllDrivers
)


// ==================== GET OWN DRIVER PROFILE ====================

router.get(
    "/me",
    validate,
    verifyAccount,
    authorizeRoles("driver"),
    tenantIsolation,
    getOwnDriverProfile
)


// ==================== UPDATE OWN AVAILABILITY ====================

router.patch(
    "/me/availability",
    validate,
    verifyAccount,
    authorizeRoles("driver"),
    tenantIsolation,
    updateOwnDriverAvailability
)


// ==================== GET DRIVER LICENSE ====================

router.get(
    "/:id/license",
    validate,
    verifyAccount,
    authorizeRoles("company_admin", "dispatcher"),
    tenantIsolation,
    getDriverLicense
)


// ==================== UPDATE DRIVER LICENSE ====================

router.patch(
    "/:id/license",
    validate,
    verifyAccount,
    authorizeRoles("company_admin"),
    tenantIsolation,
    updateDriverLicense
)


// ==================== UPDATE DRIVER AVAILABILITY ====================

router.patch(
    "/:id/availability",
    validate,
    verifyAccount,
    authorizeRoles("company_admin", "dispatcher"),
    tenantIsolation,
    updateDriverAvailability
)


// ==================== GET DRIVER BY ID ====================

router.get(
    "/:id",
    validate,
    verifyAccount,
    authorizeRoles("company_admin", "dispatcher"),
    tenantIsolation,
    getDriverById
)


// ==================== UPDATE DRIVER ====================

router.patch(
    "/:id",
    validate,
    verifyAccount,
    authorizeRoles("company_admin"),
    tenantIsolation,
    updateDriver
)


module.exports = router
