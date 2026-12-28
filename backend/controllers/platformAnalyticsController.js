const {

    getPlatformOverviewService,

    getPlatformCompaniesService,

    getPlatformCompanyService

} = require("../services/platformAnalyticsServices")


// ==================== PLATFORM OVERVIEW ====================

const getPlatformOverview = async (req, res) => {

    const overview = await getPlatformOverviewService(

        req.user.userId,

        req.query
    )

    res.set(

        "Cache-Control",

        "private, no-store"
    )

    res.status(200).json({

        success: true,

        message: "Platform analytics retrieved successfully",

        overview
    })
}


// ==================== COMPANY ANALYTICS LIST ====================

const getPlatformCompanies = async (req, res) => {

    const result = await getPlatformCompaniesService(

        req.user.userId,

        req.query
    )

    res.set(

        "Cache-Control",

        "private, no-store"
    )

    res.status(200).json({

        success: true,

        message: "Company analytics retrieved successfully",

        ...result
    })
}


// ==================== INDIVIDUAL COMPANY ANALYTICS ====================

const getPlatformCompany = async (req, res) => {

    const result = await getPlatformCompanyService(

        req.user.userId,

        req.params.id,

        req.query
    )

    res.set(

        "Cache-Control",

        "private, no-store"
    )

    res.status(200).json({

        success: true,

        message: "Company analytics summary retrieved successfully",

        ...result
    })
}


// ==================== EXPORTS ====================

module.exports = {

    getPlatformOverview,

    getPlatformCompanies,

    getPlatformCompany
}