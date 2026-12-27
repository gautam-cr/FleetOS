const {

    generateTripRouteService,

    getCurrentTripRouteService,

    getTripRouteHistoryService

} = require("../services/tripRouteServices")

// ==================== GENERATE TRIP ROUTE ====================

const generateTripRoute = async (req, res) => {

    const result =
        await generateTripRouteService(

            req.companyId,

            req.user.userId,

            req.params.tripId,

            req.body
        )

    res.status(201).json({

        success: true,

        message:
            "Trip route generated successfully",

        ...result
    })
}

// ==================== GET CURRENT ROUTE ====================

const getCurrentTripRoute = async (req, res) => {

    const result =
        await getCurrentTripRouteService(

            req.companyId,

            req.params.tripId
        )

    res.status(200).json({

        success: true,

        message: result.hasRoute
            ? "Current trip route retrieved"
            : "No route generated for this trip",

        ...result
    })
}

// ==================== GET ROUTE HISTORY ====================

const getTripRouteHistory = async (req, res) => {

    const result =
        await getTripRouteHistoryService(

            req.companyId,

            req.params.tripId,

            req.query
        )

    res.status(200).json({

        success: true,

        message:
            "Trip route history retrieved",

        ...result
    })
}

module.exports = {

    generateTripRoute,

    getCurrentTripRoute,

    getTripRouteHistory
}