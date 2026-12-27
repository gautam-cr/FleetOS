const {

    calculateTripETAService

} = require("../services/etaServices")

// ==================== GET TRIP ETA ====================

const getTripETA = async (req, res) => {

    const result =
        await calculateTripETAService(

            req.companyId,

            req.params.tripId
        )

    res.status(200).json({

        success: true,

        message: result.etaAvailable
            ? "Trip ETA calculated successfully"
            : "Trip ETA currently unavailable",

        ...result
    })
}

module.exports = {

    getTripETA
}