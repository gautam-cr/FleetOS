const {
    getDashboardOverviewService
} = require("../services/analyticsServices")

const {
    getDeliveryPerformanceService
} = require("../services/deliveryAnalyticsServices")

const {
    getTripPerformanceService
} = require("../services/tripAnalyticsServices")

const {
    getFleetUtilizationService
} = require("../services/fleetAnalyticsServices")

const {
    getDriverPerformanceService
} = require("../services/driverAnalyticsServices")

const {
    getRouteEfficiencyService
} = require("../services/routeAnalyticsServices")

const {
    getHistoricalTrendsService
} = require("../services/trendAnalyticsServices")


// ==================== DASHBOARD ====================

const getDashboardOverview = async (req, res) => {

    const overview = await getDashboardOverviewService(

        req.companyId,

        req.user.userId,

        req.query
    )

    res.status(200).json({

        success: true,

        message: "Dashboard overview retrieved successfully",

        overview
    })
}


// ==================== DELIVERY PERFORMANCE ====================

const getDeliveryPerformance = async (req, res) => {

    const report = await getDeliveryPerformanceService(

        req.companyId,

        req.user.userId,

        req.query
    )

    res.status(200).json({

        success: true,

        message: "Delivery performance analytics retrieved successfully",

        report
    })
}


// ==================== TRIP PERFORMANCE ====================

const getTripPerformance = async (req, res) => {

    const report = await getTripPerformanceService(

        req.companyId,

        req.user.userId,

        req.query
    )

    res.status(200).json({

        success: true,

        message: "Trip performance analytics retrieved successfully",

        report
    })
}


// ==================== FLEET UTILIZATION ====================

const getFleetUtilization = async (req, res) => {

    const report = await getFleetUtilizationService(

        req.companyId,

        req.user.userId,

        req.query
    )

    res.status(200).json({

        success: true,

        message: "Fleet utilization analytics retrieved successfully",

        report
    })
}


// ==================== DRIVER PERFORMANCE ====================

const getDriverPerformance = async (req, res) => {

    const report = await getDriverPerformanceService(

        req.companyId,

        req.user.userId,

        req.query
    )

    res.status(200).json({

        success: true,

        message: "Driver performance analytics retrieved successfully",

        report
    })
}


// ==================== ROUTE EFFICIENCY ====================

const getRouteEfficiency = async (req, res) => {

    const report = await getRouteEfficiencyService(

        req.companyId,

        req.user.userId,

        req.query
    )

    res.status(200).json({

        success: true,

        message: "Route efficiency analytics retrieved successfully",

        report
    })
}


// ==================== HISTORICAL TRENDS ====================

const getHistoricalTrends = async (req, res) => {

    const report = await getHistoricalTrendsService(

        req.companyId,

        req.user.userId,

        req.query
    )

    res.status(200).json({

        success: true,

        message: "Historical trends retrieved successfully",

        report
    })
}


// ==================== EXPORTS ====================

module.exports = {

    getDashboardOverview,

    getDeliveryPerformance,

    getTripPerformance,

    getFleetUtilization,

    getDriverPerformance,

    getRouteEfficiency,

    getHistoricalTrends
}