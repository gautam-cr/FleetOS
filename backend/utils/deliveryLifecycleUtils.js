
const createError = require("./createError")

const {
    validateFields,
    validateString
} = require("./deliveryValidationUtils")


// ==================== DELIVERY STATUSES ====================

const deliveryStatuses = [
    "created",
    "assigned",
    "in_transit",
    "arrived",
    "delivered",
    "cancelled",
    "failed"
]

const terminalStatuses = [
    "delivered",
    "cancelled",
    "failed"
]


// ==================== ALLOWED TRANSITIONS ====================

const allowedTransitions = {

    created: [
        "assigned",
        "cancelled"
    ],

    assigned: [
        "in_transit",
        "cancelled"
    ],

    in_transit: [
        "arrived",
        "failed"
    ],

    arrived: [
        "delivered",
        "failed"
    ],

    delivered: [],

    cancelled: [],

    failed: []
}


// ==================== VALIDATE TRANSITION ====================

const validateStatusTransition = (
    currentStatus,
    nextStatus
) => {

    if (!deliveryStatuses.includes(nextStatus)) {

        throw createError(
            "Invalid delivery status",
            400
        )
    }

    if (terminalStatuses.includes(currentStatus)) {

        throw createError(
            "Delivery has already reached a terminal status",
            409
        )
    }

    if (currentStatus === nextStatus) {

        throw createError(
            "Delivery already has this status",
            409
        )
    }

    const permittedStatuses =
        allowedTransitions[currentStatus] || []

    if (!permittedStatuses.includes(nextStatus)) {

        throw createError(
            `Cannot change delivery status from ${currentStatus} to ${nextStatus}`,
            409
        )
    }
}


// ==================== VALIDATE STATUS REQUEST ====================

const validateStatusUpdate = (data) => {

    validateFields(data, [
        "status",
        "remarks"
    ])

    const {
        status,
        remarks = ""
    } = data

    if (!deliveryStatuses.includes(status)) {

        throw createError(
            "Invalid delivery status",
            400
        )
    }

    const validatedRemarks = validateString(
        remarks,
        "remarks",
        500,
        true
    )

    if (
        ["cancelled", "failed"].includes(status) &&
        !validatedRemarks
    ) {

        throw createError(
            "Remarks are required for cancellation or failure",
            400
        )
    }

    return {
        status,
        remarks: validatedRemarks
    }
}


// ==================== BUILD STATUS UPDATE ====================

const buildStatusUpdate = (
    status,
    userId,
    remarks
) => {

    const changedAt = new Date()

    const updates = {
        status
    }

    switch (status) {

        case "in_transit":

            updates.pickedUpAt = changedAt
            break

        case "arrived":

            updates.arrivedAt = changedAt
            break

        case "delivered":

            updates.deliveredAt = changedAt
            break

        case "cancelled":

            updates.cancelledAt = changedAt
            updates.cancellationReason = remarks
            break

        case "failed":

            updates.failedAt = changedAt
            updates.failureReason = remarks
            break
    }

    return {

        $set: updates,

        $push: {

            statusHistory: {

                status,

                changedBy: userId,

                changedAt,

                remarks
            }
        }
    }
}


// ==================== EXPORTS ====================

module.exports = {
    deliveryStatuses,
    terminalStatuses,
    allowedTransitions,
    validateStatusTransition,
    validateStatusUpdate,
    buildStatusUpdate
}
