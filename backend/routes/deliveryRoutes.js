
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
    createDelivery,
    getAllDeliveries,
    getDeliveryById,
    updateDelivery,
    updateDeliveryStatus,
    trackDelivery,
    getDeliveryHistory
} = require("../controllers/deliveryController")

const {
    getMyDeliveries,
    getMyDeliveryById,
    trackMyDelivery,
    getMyDeliveryHistory
} = require("../controllers/customerDeliveryController")


// ==================== CREATE DELIVERY ====================

router.post(
    "/",
    validate,
    verifyAccount,
    authorizeRoles("company_admin", "dispatcher"),
    tenantIsolation,
    createDelivery
)


// ==================== GET ALL COMPANY DELIVERIES ====================

router.get(
    "/",
    validate,
    verifyAccount,
    authorizeRoles("company_admin", "dispatcher"),
    tenantIsolation,
    getAllDeliveries
)


// ==================== CUSTOMER PORTAL ROUTES ====================


// Get my deliveries.

router.get(
    "/me",
    validate,
    verifyAccount,
    authorizeRoles("customer"),
    tenantIsolation,
    getMyDeliveries
)


// Track my delivery.

router.get(
    "/me/tracking/:trackingNumber",
    validate,
    verifyAccount,
    authorizeRoles("customer"),
    tenantIsolation,
    trackMyDelivery
)


// Get my delivery history.

router.get(
    "/me/:id/history",
    validate,
    verifyAccount,
    authorizeRoles("customer"),
    tenantIsolation,
    getMyDeliveryHistory
)


// Get my delivery details.

router.get(
    "/me/:id",
    validate,
    verifyAccount,
    authorizeRoles("customer"),
    tenantIsolation,
    getMyDeliveryById
)


// ==================== EMPLOYEE TRACKING ROUTES ====================

router.get(
    "/tracking/:trackingNumber",
    validate,
    verifyAccount,
    authorizeRoles("company_admin", "dispatcher"),
    tenantIsolation,
    trackDelivery
)


// ==================== GET DELIVERY STATUS HISTORY ====================

router.get(
    "/:id/history",
    validate,
    verifyAccount,
    authorizeRoles("company_admin", "dispatcher"),
    tenantIsolation,
    getDeliveryHistory
)


// ==================== UPDATE DELIVERY STATUS ====================

router.patch(
    "/:id/status",
    validate,
    verifyAccount,
    authorizeRoles("company_admin", "dispatcher"),
    tenantIsolation,
    updateDeliveryStatus
)


// ==================== GET DELIVERY BY ID ====================

router.get(
    "/:id",
    validate,
    verifyAccount,
    authorizeRoles("company_admin", "dispatcher"),
    tenantIsolation,
    getDeliveryById
)


// ==================== UPDATE DELIVERY INFORMATION ====================

router.patch(
    "/:id",
    validate,
    verifyAccount,
    authorizeRoles("company_admin", "dispatcher"),
    tenantIsolation,
    updateDelivery
)


// ==================== EXPORT ====================

module.exports = router
