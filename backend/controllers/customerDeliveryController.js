
const {
    getMyDeliveriesService,
    getMyDeliveryByIdService,
    trackMyDeliveryService,
    getMyDeliveryHistoryService
} = require("../services/customerDeliveryServices")


// ==================== GET MY DELIVERIES ====================

const getMyDeliveries = async (req, res) => {

    const result = await getMyDeliveriesService(

        req.companyId,

        req.user.userId,

        req.query
    )

    res.status(200).json({

        success: true,

        count: result.deliveries.length,

        deliveries: result.deliveries,

        pagination: result.pagination
    })
}


// ==================== GET MY DELIVERY BY ID ====================

const getMyDeliveryById = async (req, res) => {

    const delivery = await getMyDeliveryByIdService(

        req.companyId,

        req.user.userId,

        req.params.id
    )

    res.status(200).json({

        success: true,

        delivery: delivery
    })
}


// ==================== TRACK MY DELIVERY ====================

const trackMyDelivery = async (req, res) => {

    const tracking = await trackMyDeliveryService(

        req.companyId,

        req.user.userId,

        req.params.trackingNumber
    )

    res.status(200).json({

        success: true,

        tracking: tracking
    })
}


// ==================== GET MY DELIVERY HISTORY ====================

const getMyDeliveryHistory = async (req, res) => {

    const result = await getMyDeliveryHistoryService(

        req.companyId,

        req.user.userId,

        req.params.id
    )

    res.status(200).json({

        success: true,

        ...result
    })
}


// ==================== EXPORTS ====================

module.exports = {
    getMyDeliveries,
    getMyDeliveryById,
    trackMyDelivery,
    getMyDeliveryHistory
}
