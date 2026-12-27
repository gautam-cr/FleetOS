
const createError = require("./createError")

const {
    validateFields,
    validateObjectId,
    validateSchedule,
    validateString
} = require("./deliveryValidationUtils")


// ==================== ALLOWED REQUEST FIELDS ====================

const dispatchFields = [

    "driverId",

    "vehicleId",

    "deliveryIds",

    "scheduledStartAt",

    "expectedEndAt",

    "notes"
]


// ==================== VALIDATE DELIVERY IDS ====================

const validateDeliveryIds = (deliveryIds) => {

    if (
        !Array.isArray(deliveryIds) ||
        deliveryIds.length === 0 ||
        deliveryIds.length > 50
    ) {

        throw createError(
            "A trip must contain between 1 and 50 deliveries",
            400
        )
    }

    const validatedIds = deliveryIds.map(id => {

        validateObjectId(id, "delivery ID")

        return id.toString().toLowerCase()
    })

    const uniqueIds = new Set(validatedIds)

    if (uniqueIds.size !== validatedIds.length) {

        throw createError(
            "Duplicate delivery IDs are not allowed",
            400
        )
    }

    return validatedIds
}


// ==================== VALIDATE DISPATCH REQUEST ====================

const validateDispatchRequest = (data) => {

    validateFields(
        data,
        dispatchFields
    )

    const {

        driverId,

        vehicleId,

        deliveryIds,

        scheduledStartAt,

        expectedEndAt,

        notes = ""

    } = data


    validateObjectId(
        driverId,
        "driver ID"
    )

    validateObjectId(
        vehicleId,
        "vehicle ID"
    )


    const validatedDeliveryIds =
        validateDeliveryIds(deliveryIds)


    const schedule = validateSchedule(

        scheduledStartAt,

        expectedEndAt
    )


    return {

        driverId:
            driverId.toString().toLowerCase(),

        vehicleId:
            vehicleId.toString().toLowerCase(),

        deliveryIds:
            validatedDeliveryIds,

        scheduledStartAt:
            schedule.scheduledPickupAt,

        expectedEndAt:
            schedule.expectedDeliveryAt,

        notes: validateString(
            notes,
            "dispatch notes",
            1000,
            true
        )
    }
}


// ==================== EXPORT ====================

module.exports = {
    validateDispatchRequest
}
