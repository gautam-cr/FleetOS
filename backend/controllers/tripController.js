
const {
    validateDispatchService
} = require("../services/dispatchServices")

const {
    createTripService
} = require("../services/tripServices")

const {
    getAllTripsService,
    getTripByIdService
} = require("../services/tripQueryServices")

const {
    startTripService,
    pickupDeliveryService
} = require("../services/tripLifecycleServices")

const {
    arriveDeliveryService,
    completeDeliveryService,
    completeTripService
} = require("../services/tripCompletionServices")

const {
    cancelTripService,
    failTripService
} = require("../services/tripCancellationServices")

const {
    getMyTripsService,
    getMyTripByIdService,
    getMyActiveTripService
} = require("../services/driverTripServices")


// ==================== VALIDATE DISPATCH ====================

const validateDispatch = async (req, res) => {

    const eligibility =
        await validateDispatchService(

            req.companyId,

            req.body
        )

    res.status(200).json({

        success: true,

        message:
            "Dispatch eligibility validation passed",

        eligibility
    })
}


// ==================== CREATE TRIP ====================

const createTrip = async (req, res) => {

    const result = await createTripService(

        req.companyId,

        req.user.userId,

        req.body
    )

    res.status(201).json({

        success: true,

        message:
            "Trip created and resources reserved successfully",

        ...result
    })
}


// ==================== GET ALL TRIPS ====================

const getAllTrips = async (req, res) => {

    const result = await getAllTripsService(

        req.companyId,

        req.query
    )

    res.status(200).json({

        success: true,

        message:
            "Trips retrieved successfully",

        ...result
    })
}


// ==================== GET TRIP BY ID ====================

const getTripById = async (req, res) => {

    const trip = await getTripByIdService(

        req.companyId,

        req.params.id
    )

    res.status(200).json({

        success: true,

        message:
            "Trip retrieved successfully",

        trip
    })
}


// ==================== START TRIP ====================

const startTrip = async (req, res) => {

    const result = await startTripService(

        req.companyId,

        req.user.userId,

        req.params.id,

        req.body
    )

    res.status(200).json({

        success: true,

        message:
            "Trip started successfully",

        ...result
    })
}


// ==================== PICKUP DELIVERY ====================

const pickupDelivery = async (req, res) => {

    const result = await pickupDeliveryService(

        req.companyId,

        req.user.userId,

        req.params.id,

        req.params.deliveryId,

        req.body ?? {}
    )

    res.status(200).json({

        success: true,

        message:
            "Delivery picked up successfully",

        ...result
    })
}


// ==================== ARRIVE DELIVERY ====================

const arriveDelivery = async (req, res) => {

    const result = await arriveDeliveryService(

        req.companyId,

        req.user.userId,

        req.params.id,

        req.params.deliveryId,

        req.body ?? {}
    )

    res.status(200).json({

        success: true,

        message:
            "Arrival recorded successfully",

        ...result
    })
}


// ==================== COMPLETE DELIVERY ====================

const completeDelivery = async (req, res) => {

    const result = await completeDeliveryService(

        req.companyId,

        req.user.userId,

        req.params.id,

        req.params.deliveryId,

        req.body ?? {}
    )

    res.status(200).json({

        success: true,

        message:
            "Delivery completed successfully",

        ...result
    })
}


// ==================== COMPLETE TRIP ====================

const completeTrip = async (req, res) => {

    const result = await completeTripService(

        req.companyId,

        req.user.userId,

        req.params.id,

        req.body
    )

    res.status(200).json({

        success: true,

        message:
            "Trip completed and resources released successfully",

        ...result
    })
}


// ==================== CANCEL TRIP ====================

const cancelTrip = async (req, res) => {

    const result = await cancelTripService(

        req.companyId,

        req.user.userId,

        req.params.id,

        req.body
    )

    res.status(200).json({

        success: true,

        message:
            "Trip cancelled and resources released successfully",

        ...result
    })
}


// ==================== FAIL TRIP ====================

const failTrip = async (req, res) => {

    const result = await failTripService(

        req.companyId,

        req.user.userId,

        req.params.id,

        req.body
    )

    res.status(200).json({

        success: true,

        message:
            "Trip marked as failed and resources released successfully",

        ...result
    })
}


// ==================== GET MY TRIPS ====================

const getMyTrips = async (req, res) => {

    const result = await getMyTripsService(

        req.companyId,

        req.user.userId,

        req.query
    )

    res.status(200).json({

        success: true,

        message:
            "Driver trips retrieved successfully",

        ...result
    })
}


// ==================== GET MY TRIP BY ID ====================

const getMyTripById = async (req, res) => {

    const trip = await getMyTripByIdService(

        req.companyId,

        req.user.userId,

        req.params.id
    )

    res.status(200).json({

        success: true,

        message:
            "Driver trip retrieved successfully",

        trip
    })
}


// ==================== GET MY ACTIVE TRIP ====================

const getMyActiveTrip = async (req, res) => {

    const result = await getMyActiveTripService(

        req.companyId,

        req.user.userId
    )

    res.status(200).json({

        success: true,

        message: result.hasActiveTrip

            ? "Active trip retrieved successfully"

            : "No active trip found",

        ...result
    })
}


// ==================== EXPORT ====================

module.exports = {

    validateDispatch,

    createTrip,

    getAllTrips,

    getTripById,

    startTrip,

    pickupDelivery,

    arriveDelivery,

    completeDelivery,

    completeTrip,

    cancelTrip,

    failTrip,

    getMyTrips,

    getMyTripById,

    getMyActiveTrip
}
