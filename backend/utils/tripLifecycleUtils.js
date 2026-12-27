
const mongoose = require("mongoose")

const createError = require("./createError")


const allowedTransitions = {

    assigned: [
        "in_progress",
        "cancelled"
    ],

    in_progress: [
        "completed",
        "failed"
    ],

    completed: [],

    cancelled: [],

    failed: []
}


// ==================== VALIDATE OBJECT ID ====================

const validateObjectId = (id, field) => {

    if (!mongoose.isObjectIdOrHexString(id)) {

        throw createError(
            `Invalid ${field}`,
            400
        )
    }

    return id
}


// ==================== VALIDATE REQUEST FIELDS ====================

const validateFields = (data, allowedFields) => {

    if (
        !data ||
        typeof data !== "object" ||
        Array.isArray(data)
    ) {

        throw createError(
            "Invalid request body",
            400
        )
    }

    for (const field of Object.keys(data)) {

        if (!allowedFields.includes(field)) {

            throw createError(
                `Unsupported field: ${field}`,
                400
            )
        }
    }
}


// ==================== VALIDATE REMARKS ====================

const validateRemarks = (remarks = "") => {

    if (
        typeof remarks !== "string" ||
        remarks.trim().length > 500
    ) {

        throw createError(
            "Remarks must not exceed 500 characters",
            400
        )
    }

    return remarks.trim()
}


// ==================== VALIDATE ODOMETER ====================

const validateOdometer = (
    value,
    field = "odometerKm"
) => {

    if (
        typeof value !== "number" ||
        !Number.isFinite(value) ||
        value < 0 ||
        value > Number.MAX_SAFE_INTEGER
    ) {

        throw createError(
            `${field} must be a valid non-negative number`,
            400
        )
    }

    return value
}


// ==================== VALIDATE TRANSITION ====================

const validateTripTransition = (
    currentStatus,
    nextStatus
) => {

    if (
        !allowedTransitions[currentStatus]?.includes(
            nextStatus
        )
    ) {

        throw createError(

            `Cannot change trip status from ${currentStatus} to ${nextStatus}`,

            409
        )
    }
}


// ==================== VALIDATE START TRIP ====================

const validateStartTrip = data => {

    validateFields(data, [

        "startOdometerKm",

        "remarks"
    ])

    return {

        startOdometerKm: validateOdometer(

            data.startOdometerKm,

            "startOdometerKm"
        ),

        remarks: validateRemarks(data.remarks)
    }
}


// ==================== VALIDATE PICKUP ====================

const validatePickup = data => {

    validateFields(data, [
        "remarks"
    ])

    return {

        remarks: validateRemarks(data.remarks)
    }
}


// ==================== EXPORT ====================

module.exports = {

    validateObjectId,

    validateFields,

    validateRemarks,

    validateOdometer,

    validateTripTransition,

    validateStartTrip,

    validatePickup
}
