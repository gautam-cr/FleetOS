
const Delivery = require("../models/deliveryModel")
const User = require("../models/userModel")
const createError = require("../utils/createError")

const {
    validateObjectId,
    validateString
} = require("../utils/deliveryValidationUtils")


// ==================== TRACKING NUMBER VALIDATION ====================

const validateTrackingNumber = (value) => {

    const trackingNumber = validateString(
        value,
        "tracking number",
        50
    ).toUpperCase()

    const trackingPattern =
        /^FOS-\d{8}-[A-F0-9]{16}$/

    if (!trackingPattern.test(trackingNumber)) {

        throw createError(
            "Invalid tracking number format",
            400
        )
    }

    return trackingNumber
}


// ==================== FORMAT STATUS HISTORY ====================

const formatStatusHistory = (history = []) => {

    return history.map((entry, index) => ({

        sequence: index + 1,

        status: entry.status,

        changedBy: entry.changedBy || null,

        changedAt: entry.changedAt,

        remarks: entry.remarks || ""

    }))
}


// ==================== TRACK DELIVERY ====================

const trackDeliveryService = async (
    companyId,
    trackingNumber
) => {

    const normalizedTrackingNumber =
        validateTrackingNumber(trackingNumber)

    const delivery = await Delivery.findOne({

        companyId: companyId,

        trackingNumber: normalizedTrackingNumber

    })

        .select(
            "_id trackingNumber status priority " +
            "pickupAddress.city pickupAddress.state " +
            "deliveryAddress.city deliveryAddress.state " +
            "scheduledPickupAt expectedDeliveryAt " +
            "pickedUpAt arrivedAt deliveredAt " +
            "cancelledAt failedAt " +
            "cancellationReason failureReason " +
            "statusHistory createdAt updatedAt"
        )

        .populate({

            path: "statusHistory.changedBy",

            model: User,

            match: {
                companyId: companyId
            },

            select: "_id name role"
        })

        .lean()

    if (!delivery) {

        throw createError(
            "Delivery not found",
            404
        )
    }

    return {

        deliveryId: delivery._id,

        trackingNumber: delivery.trackingNumber,

        status: delivery.status,

        priority: delivery.priority,

        origin: {

            city: delivery.pickupAddress.city,

            state: delivery.pickupAddress.state
        },

        destination: {

            city: delivery.deliveryAddress.city,

            state: delivery.deliveryAddress.state
        },

        schedule: {

            scheduledPickupAt:
                delivery.scheduledPickupAt,

            expectedDeliveryAt:
                delivery.expectedDeliveryAt
        },

        actualTimestamps: {

            pickedUpAt: delivery.pickedUpAt,

            arrivedAt: delivery.arrivedAt,

            deliveredAt: delivery.deliveredAt,

            cancelledAt: delivery.cancelledAt,

            failedAt: delivery.failedAt
        },

        cancellationReason:
            delivery.cancellationReason || "",

        failureReason:
            delivery.failureReason || "",

        statusHistory: formatStatusHistory(
            delivery.statusHistory
        ),

        createdAt: delivery.createdAt,

        updatedAt: delivery.updatedAt
    }
}


// ==================== GET DELIVERY STATUS HISTORY ====================

const getDeliveryHistoryService = async (
    companyId,
    id
) => {

    validateObjectId(id, "delivery ID")

    const delivery = await Delivery.findOne({

        _id: id,

        companyId: companyId

    })

        .select(
            "_id trackingNumber status " +
            "statusHistory createdAt updatedAt"
        )

        .populate({

            path: "statusHistory.changedBy",

            model: User,

            match: {
                companyId: companyId
            },

            select: "_id name role"
        })

        .lean()

    if (!delivery) {

        throw createError(
            "Delivery not found",
            404
        )
    }

    const history = formatStatusHistory(
        delivery.statusHistory
    )

    return {

        deliveryId: delivery._id,

        trackingNumber: delivery.trackingNumber,

        currentStatus: delivery.status,

        totalEvents: history.length,

        latestEvent:

            history.length > 0

                ? history[history.length - 1]

                : null,

        history,

        createdAt: delivery.createdAt,

        updatedAt: delivery.updatedAt
    }
}


// ==================== EXPORTS ====================

module.exports = {
    trackDeliveryService,
    getDeliveryHistoryService
}
