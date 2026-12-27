const {

    getTripGeofencesService

} = require("../services/geofenceServices")

// ==================== GET TRIP GEOFENCES ====================

const getTripGeofences = async (
    req,
    res
) => {

    const result =
        await getTripGeofencesService(

            req.companyId,

            req.params.tripId
        )

    res.status(200).json({

        success: true,

        message:
            "Trip geofences evaluated successfully",

        ...result
    })
}

module.exports = {

    getTripGeofences
}