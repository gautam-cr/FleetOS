const express = require("express")

const router = express.Router()

const validate = require("../middleware/validateToken")

const verifyAccount = require("../middleware/verifyAccount")

const authorizeRoles = require("../middleware/authorizeRoles")

const tenantIsolation = require("../middleware/tenantIsolation")

const platformAnalyticsRoutes = require(

    "./platformAnalyticsRoutes"
)

const {

    getDashboardOverview,

    getDeliveryPerformance,

    getTripPerformance,

    getFleetUtilization,

    getDriverPerformance,

    getRouteEfficiency,

    getHistoricalTrends

} = require("../controllers/analyticsController")

const {

    generateAnalyticsReport

} = require("../controllers/reportController")


// ==================== PLATFORM ANALYTICS ====================

// Mount before company-specific middleware.

router.use(

    "/platform",

    platformAnalyticsRoutes
)


// ==================== TENANT ANALYTICS SECURITY ====================

router.use(

    validate,

    verifyAccount,

    authorizeRoles(

        "company_admin",

        "dispatcher"
    ),

    tenantIsolation
)


// ==================== TENANT ANALYTICS ====================

router.get("/overview", getDashboardOverview)

router.get("/deliveries", getDeliveryPerformance)

router.get("/trips", getTripPerformance)

router.get("/fleet", getFleetUtilization)

router.get("/drivers", getDriverPerformance)

router.get("/routes", getRouteEfficiency)

router.get("/trends", getHistoricalTrends)


// ==================== REPORT GENERATION ====================

router.get(

    "/reports/:type",

    generateAnalyticsReport
)


// ==================== EXPORTS ====================

module.exports = router