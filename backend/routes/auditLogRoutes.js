const express = require("express")

const router = express.Router()

const validate = require("../middleware/validateToken")

const verifyAccount = require("../middleware/verifyAccount")

const authorizeRoles = require("../middleware/authorizeRoles")

const tenantIsolation = require("../middleware/tenantIsolation")

const {

    getCompanyAuditLogs,

    getCompanyAuditLogById,

    getPlatformAuditLogs,

    getPlatformAuditLogById

} = require("../controllers/auditLogController")


// ==================== AUTHENTICATION ====================

router.use(
    validate,
    verifyAccount
)


// ==================== SUPER ADMIN ROUTES ====================

router.get(

    "/platform",

    authorizeRoles("super_admin"),

    getPlatformAuditLogs
)

router.get(

    "/platform/:id",

    authorizeRoles("super_admin"),

    getPlatformAuditLogById
)


// ==================== COMPANY ADMIN ROUTES ====================

router.get(

    "/",

    authorizeRoles("company_admin"),

    tenantIsolation,

    getCompanyAuditLogs
)

router.get(

    "/:id",

    authorizeRoles("company_admin"),

    tenantIsolation,

    getCompanyAuditLogById
)


module.exports = router