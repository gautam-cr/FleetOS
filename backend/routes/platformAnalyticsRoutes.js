const express = require("express")

const router = express.Router()

const validate = require("../middleware/validateToken")

const verifyAccount = require("../middleware/verifyAccount")

const authorizeRoles = require("../middleware/authorizeRoles")

const {

    getPlatformOverview,

    getPlatformCompanies,

    getPlatformCompany

} = require("../controllers/platformAnalyticsController")


// ==================== SUPER ADMIN SECURITY ====================

router.use(

    validate,

    verifyAccount,

    authorizeRoles("super_admin")
)


// ==================== PLATFORM OVERVIEW ====================

router.get(

    "/overview",

    getPlatformOverview
)


// ==================== ALL COMPANY ANALYTICS ====================

router.get(

    "/companies",

    getPlatformCompanies
)


// ==================== INDIVIDUAL COMPANY ANALYTICS ====================

router.get(

    "/companies/:id",

    getPlatformCompany
)


// ==================== EXPORTS ====================

module.exports = router