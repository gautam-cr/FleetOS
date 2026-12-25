
const express = require("express")
const router = express.Router()

const validate = require("../middleware/validateToken")
const verifyAccount = require("../middleware/verifyAccount")
const authorizeRoles = require("../middleware/authorizeRoles")
const tenantIsolation = require("../middleware/tenantIsolation")

const {
    createVehicle,
    getAllVehicles,
    getVehicleById,
    updateVehicle,
    getVehicleDocuments,
    updateVehicleDocuments,
    updateVehicleAvailability,
    assignDriver,
    unassignDriver
} = require("../controllers/vehicleController")


// ==================== REGISTER VEHICLE ====================

router.post(
    "/",
    validate,
    verifyAccount,
    authorizeRoles("company_admin"),
    tenantIsolation,
    createVehicle
)


// ==================== GET ALL COMPANY VEHICLES ====================

router.get(
    "/",
    validate,
    verifyAccount,
    authorizeRoles("company_admin", "dispatcher"),
    tenantIsolation,
    getAllVehicles
)


// ==================== GET VEHICLE DOCUMENTS ====================

router.get(
    "/:id/documents",
    validate,
    verifyAccount,
    authorizeRoles("company_admin", "dispatcher"),
    tenantIsolation,
    getVehicleDocuments
)


// ==================== UPDATE VEHICLE DOCUMENTS ====================

router.patch(
    "/:id/documents",
    validate,
    verifyAccount,
    authorizeRoles("company_admin"),
    tenantIsolation,
    updateVehicleDocuments
)


// ==================== UPDATE VEHICLE AVAILABILITY ====================

router.patch(
    "/:id/availability",
    validate,
    verifyAccount,
    authorizeRoles("company_admin", "dispatcher"),
    tenantIsolation,
    updateVehicleAvailability
)


// ==================== ASSIGN DRIVER ====================

router.patch(
    "/:id/assign-driver",
    validate,
    verifyAccount,
    authorizeRoles("company_admin", "dispatcher"),
    tenantIsolation,
    assignDriver
)


// ==================== UNASSIGN DRIVER ====================

router.patch(
    "/:id/unassign-driver",
    validate,
    verifyAccount,
    authorizeRoles("company_admin", "dispatcher"),
    tenantIsolation,
    unassignDriver
)


// ==================== GET VEHICLE BY ID ====================

router.get(
    "/:id",
    validate,
    verifyAccount,
    authorizeRoles("company_admin", "dispatcher"),
    tenantIsolation,
    getVehicleById
)


// ==================== UPDATE VEHICLE INFORMATION ====================

router.patch(
    "/:id",
    validate,
    verifyAccount,
    authorizeRoles("company_admin"),
    tenantIsolation,
    updateVehicle
)


// ==================== EXPORT ====================

module.exports = router
