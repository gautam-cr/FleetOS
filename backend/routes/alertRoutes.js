const express = require("express")

const router = express.Router()

const validate = require("../middleware/validateToken")

const verifyAccount = require("../middleware/verifyAccount")

const authorizeRoles = require("../middleware/authorizeRoles")

const tenantIsolation = require("../middleware/tenantIsolation")

const {

    getAllAlerts,

    getAlertById,

    acknowledgeAlert,

    resolveAlert

} = require("../controllers/alertController")


// ==================== SHARED SECURITY ====================

router.use(

    validate,

    verifyAccount,

    authorizeRoles(
        "company_admin",
        "dispatcher"
    ),

    tenantIsolation
)


// ==================== GET ALL ALERTS ====================

router.get(
    "/",
    getAllAlerts
)


// ==================== GET ALERT BY ID ====================

router.get(
    "/:id",
    getAlertById
)


// ==================== ACKNOWLEDGE ALERT ====================

router.patch(
    "/:id/acknowledge",
    acknowledgeAlert
)


// ==================== RESOLVE ALERT ====================

router.patch(
    "/:id/resolve",
    resolveAlert
)


// ==================== EXPORT ====================

module.exports = router