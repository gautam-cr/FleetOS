
const {
    createDeliveryService,
    getDeliveryByIdService,
    updateDeliveryService,
    updateDeliveryStatusService
} = require("../services/deliveryServices")

const {
    getAllDeliveriesService
} = require("../services/deliveryQueryServices")

const {
    trackDeliveryService,
    getDeliveryHistoryService
} = require("../services/deliveryTrackingServices")


// ==================== CREATE DELIVERY ====================

const createDelivery = async (req, res) => {

    const delivery = await createDeliveryService(
        req.companyId,
        req.user.userId,
        req.body
    )

    res.status(201).json({
        success: true,
        message: "Delivery created successfully",
        delivery: delivery
    })
}


// ==================== GET ALL COMPANY DELIVERIES ====================

const getAllDeliveries = async (req, res) => {

    const result = await getAllDeliveriesService(

        req.companyId,

        req.query
    )

    res.status(200).json({

        success: true,

        count: result.deliveries.length,

        deliveries: result.deliveries,

        pagination: result.pagination
    })
}


// ==================== GET DELIVERY BY ID ====================

const getDeliveryById = async (req, res) => {

    const delivery = await getDeliveryByIdService(
        req.companyId,
        req.params.id
    )

    res.status(200).json({
        success: true,
        delivery: delivery
    })
}


// ==================== UPDATE DELIVERY INFORMATION ====================

const updateDelivery = async (req, res) => {

    const delivery = await updateDeliveryService(
        req.companyId,
        req.params.id,
        req.body
    )

    res.status(200).json({
        success: true,
        message: "Delivery information updated successfully",
        delivery: delivery
    })
}


// ==================== UPDATE DELIVERY STATUS ====================

const updateDeliveryStatus = async (req, res) => {

    const delivery = await updateDeliveryStatusService(
        req.companyId,
        req.user.userId,
        req.params.id,
        req.body
    )

    res.status(200).json({
        success: true,
        message: "Delivery status updated successfully",
        delivery: delivery
    })
}


// ==================== TRACK DELIVERY ====================

const trackDelivery = async (req, res) => {

    const tracking = await trackDeliveryService(
        req.companyId,
        req.params.trackingNumber
    )

    res.status(200).json({

        success: true,

        tracking: tracking
    })
}


// ==================== GET DELIVERY STATUS HISTORY ====================

const getDeliveryHistory = async (req, res) => {

    const history = await getDeliveryHistoryService(
        req.companyId,
        req.params.id
    )

    res.status(200).json({

        success: true,

        ...history
    })
}


// ==================== EXPORTS ====================

module.exports = {
    createDelivery,
    getAllDeliveries,
    getDeliveryById,
    updateDelivery,
    updateDeliveryStatus,
    trackDelivery,
    getDeliveryHistory
}
