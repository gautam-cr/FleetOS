const {

    recordGPSLocationService

} = require("../services/gpsServices")

const {

    getLatestVehicleLocationService,

    getVehicleLocationHistoryService

} = require("../services/gpsQueryServices")

const {

    broadcastGPSLocationService

} = require("../services/gpsBroadcastServices")

const {

    getDriverTripLocationService,

    getCustomerDeliveryLocationService

} = require("../services/privateTrackingServices")

const {

    getTrackingReliability

} = require("../utils/trackingReliabilityUtils")

const {

    processRoutingGPSService

} = require("../services/routeEventServices")

const Trip = require("../models/tripModel")


// ==================== RECORD GPS LOCATION ====================

const recordGPSLocation = async (req, res) => {

    const result = await recordGPSLocationService(

        req.companyId,

        req.user.userId,

        req.body

    )

    if (!result.duplicate) {

        broadcastGPSLocationService(
            result.gpsLocation
        ).catch(error => {

            console.error(

                "GPS broadcasting failed:",

                error.message

            )
        })

        // Phase 11.9: Real-time routing intelligence

        processRoutingGPSService(
            result.gpsLocation
        ).catch(error => {

            console.error(

                "Routing GPS processing failed:",

                error.message

            )
        })
    }

    res.status(result.duplicate ? 200 : 201).json({

        success: true,

        message: result.duplicate

            ? "GPS location already recorded"

            : "GPS location recorded successfully",

        ...result,

        tracking: getTrackingReliability(

            result.gpsLocation,

            true

        )

    })
}


// ==================== LATEST VEHICLE LOCATION ====================

const getLatestVehicleLocation = async (req, res) => {

    const result = await getLatestVehicleLocationService(

        req.companyId,

        req.params.vehicleId

    )

    const activeTrip = await Trip.findOne({

        companyId: req.companyId,

        vehicleId: result.vehicle._id,

        status: "in_progress",

        isActive: true

    }).select("_id startedAt").lean()

    const trackingActive = Boolean(

        activeTrip &&

        result.vehicle.isActive &&

        result.vehicle.availabilityStatus === "on_trip"

    )

    const belongsToActiveTrip = Boolean(

        activeTrip &&

        result.latestLocation &&

        String(result.latestLocation.tripId) ===

        String(activeTrip._id) &&

        activeTrip.startedAt &&

        new Date(result.latestLocation.recordedAt) >=

        new Date(activeTrip.startedAt)

    )

    const trackingLocation = trackingActive

        ? (
            belongsToActiveTrip

                ? result.latestLocation

                : null
        )

        : result.latestLocation

    res.status(200).json({

        success: true,

        message: result.hasLocation

            ? "Latest vehicle location retrieved successfully"

            : "No GPS location recorded for this vehicle",

        ...result,

        activeTripId: activeTrip

            ? String(activeTrip._id)

            : null,

        belongsToActiveTrip,

        tracking: getTrackingReliability(

            trackingLocation,

            trackingActive

        )

    })
}


// ==================== VEHICLE LOCATION HISTORY ====================

const getVehicleLocationHistory = async (req, res) => {

    const result = await getVehicleLocationHistoryService(

        req.companyId,

        req.params.vehicleId,

        req.query

    )

    res.status(200).json({

        success: true,

        message: result.hasLocationHistory

            ? "Vehicle location history retrieved successfully"

            : "No GPS history found for the selected filters",

        ...result

    })
}


// ==================== DRIVER TRIP LOCATION ====================

const getDriverTripLocation = async (req, res) => {

    const result = await getDriverTripLocationService(

        req.companyId,

        req.user.userId

    )

    res.status(200).json({

        success: true,

        message: result.hasLocation

            ? "Trip location retrieved successfully"

            : "No active trip location available",

        ...result,

        tracking: getTrackingReliability(

            result.latestLocation,

            result.hasActiveTrip

        )

    })
}


// ==================== CUSTOMER DELIVERY LOCATION ====================

const getCustomerDeliveryLocation = async (req, res) => {

    const result = await getCustomerDeliveryLocationService(

        req.companyId,

        req.user.userId,

        req.params.deliveryId

    )

    res.status(200).json({

        success: true,

        message: result.hasLocation

            ? "Delivery location retrieved successfully"

            : "No live delivery location available",

        ...result,

        tracking: getTrackingReliability(

            result.latestLocation,

            result.trackingAvailable

        )

    })
}


module.exports = {

    recordGPSLocation,

    getLatestVehicleLocation,

    getVehicleLocationHistory,

    getDriverTripLocation,

    getCustomerDeliveryLocation

}