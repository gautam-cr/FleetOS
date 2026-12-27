const {

    getRouteDeviationService

} = require(
    "../services/routeDeviationServices"
)

// ==================== GET ROUTE DEVIATION ====================

const getRouteDeviation = async (
    req,
    res
) => {

    const result =
        await getRouteDeviationService(

            req.companyId,

            req.params.tripId
        )

    res.status(200).json({

        success: true,

        message:
            result.detectionAvailable

                ? "Route deviation evaluated successfully"

                : "Route deviation detection currently unavailable",

        ...result
    })
}

module.exports = {

    getRouteDeviation
}