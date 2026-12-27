
const mongoose = require("mongoose")
const createError = require("./createError")


// ==================== CONSTANTS ====================

const deliveryPriorities = [
    "low",
    "normal",
    "high",
    "urgent"
]

const deliveryFields = [
    "customerId",
    "pickupAddress",
    "deliveryAddress",
    "packageDetails",
    "scheduledPickupAt",
    "expectedDeliveryAt",
    "priority",
    "specialInstructions"
]

const addressFields = [
    "contactName",
    "contactPhone",
    "addressLine",
    "city",
    "state",
    "postalCode",
    "country",
    "location"
]

const packageFields = [
    "description",
    "weightKg",
    "quantity",
    "isFragile"
]


// ==================== FIELD VALIDATION ====================

const validateFields = (data, allowedFields) => {

    if (
        !data ||
        typeof data !== "object" ||
        Array.isArray(data) ||
        Object.keys(data).length === 0
    ) {

        throw createError("Invalid request body", 400)
    }

    const invalidFields = Object.keys(data).filter(
        field => !allowedFields.includes(field)
    )

    if (invalidFields.length > 0) {

        throw createError(
            "Invalid fields: " + invalidFields.join(", "),
            400
        )
    }
}


// ==================== STRING VALIDATION ====================

const validateString = (
    value,
    field,
    maxLength,
    allowEmpty = false
) => {

    if (typeof value !== "string") {

        throw createError("Invalid " + field, 400)
    }

    const normalized = value.trim()

    if (
        (!allowEmpty && !normalized) ||
        normalized.length > maxLength
    ) {

        throw createError("Invalid " + field, 400)
    }

    return normalized
}


// ==================== OBJECT ID VALIDATION ====================

const validateObjectId = (id, field) => {

    if (!mongoose.isObjectIdOrHexString(id)) {

        throw createError("Invalid " + field, 400)
    }

    return id
}


// ==================== PHONE VALIDATION ====================

const validatePhone = (value, field) => {

    const phone = validateString(value, field, 20)

    const normalized = phone.replace(/[\s-]/g, "")

    if (!/^\+?[0-9]{10,15}$/.test(normalized)) {

        throw createError("Invalid " + field, 400)
    }

    return normalized
}


// ==================== POSTAL CODE VALIDATION ====================

const validatePostalCode = (value, field) => {

    if (
        typeof value !== "string" ||
        !/^[1-9]\d{5}$/.test(value.trim())
    ) {

        throw createError("Invalid " + field, 400)
    }

    return value.trim()
}


// ==================== LOCATION VALIDATION ====================

const validateLocation = (location, field) => {

    validateFields(location, [
        "type",
        "coordinates"
    ])

    const {
        type = "Point",
        coordinates
    } = location

    if (type !== "Point") {

        throw createError(
            "Invalid location type for " + field,
            400
        )
    }

    if (
        !Array.isArray(coordinates) ||
        coordinates.length !== 2 ||
        !coordinates.every(Number.isFinite)
    ) {

        throw createError(
            "Invalid coordinates for " + field,
            400
        )
    }

    const [longitude, latitude] = coordinates

    if (
        longitude < -180 ||
        longitude > 180 ||
        latitude < -90 ||
        latitude > 90
    ) {

        throw createError(
            "Invalid longitude or latitude for " + field,
            400
        )
    }

    return {
        type: "Point",
        coordinates: [longitude, latitude]
    }
}


// ==================== ADDRESS VALIDATION ====================

const validateAddress = (address, field) => {

    validateFields(address, addressFields)

    const {
        contactName,
        contactPhone,
        addressLine,
        city,
        state = "Kerala",
        postalCode,
        country = "India",
        location
    } = address

    if (country !== "India") {

        throw createError(
            "Only Indian delivery addresses are supported",
            400
        )
    }

    const validatedAddress = {

        contactName: validateString(
            contactName,
            field + " contact name",
            100
        ),

        contactPhone: validatePhone(
            contactPhone,
            field + " contact phone"
        ),

        addressLine: validateString(
            addressLine,
            field + " address line",
            500
        ),

        city: validateString(
            city,
            field + " city",
            100
        ),

        state: validateString(
            state,
            field + " state",
            100
        ),

        postalCode: validatePostalCode(
            postalCode,
            field + " postal code"
        ),

        country: "India"
    }

    if (location !== undefined) {

        validatedAddress.location = validateLocation(
            location,
            field
        )
    }

    return validatedAddress
}


// ==================== PACKAGE VALIDATION ====================

const validatePackageDetails = (packageDetails) => {

    validateFields(packageDetails, packageFields)

    const {
        description,
        weightKg,
        quantity,
        isFragile = false
    } = packageDetails

    if (
        typeof weightKg !== "number" ||
        !Number.isFinite(weightKg) ||
        weightKg <= 0
    ) {

        throw createError(
            "Package weight must be greater than zero",
            400
        )
    }

    if (
        !Number.isSafeInteger(quantity) ||
        quantity < 1
    ) {

        throw createError(
            "Quantity must be a positive integer",
            400
        )
    }

    if (typeof isFragile !== "boolean") {

        throw createError(
            "isFragile must be a boolean",
            400
        )
    }

    return {

        description: validateString(
            description,
            "package description",
            500
        ),

        weightKg,
        quantity,
        isFragile
    }
}


// ==================== DATE VALIDATION ====================

const validateDateTime = (value, field) => {

    // Require an ISO datetime with an explicit timezone.

    const pattern =
        /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.\d{1,3})?(Z|[+-]\d{2}:\d{2})$/

    if (typeof value !== "string") {

        throw createError("Invalid " + field, 400)
    }

    const match = value.match(pattern)

    if (!match) {

        throw createError(
            field + " must be an ISO datetime with timezone",
            400
        )
    }

    const year = Number(match[1])
    const month = Number(match[2])
    const day = Number(match[3])
    const hour = Number(match[4])
    const minute = Number(match[5])
    const second = Number(match[6])

    const calendarDate = new Date(
        Date.UTC(year, month - 1, day)
    )

    if (
        year < 2000 ||
        calendarDate.getUTCFullYear() !== year ||
        calendarDate.getUTCMonth() !== month - 1 ||
        calendarDate.getUTCDate() !== day ||
        hour > 23 ||
        minute > 59 ||
        second > 59
    ) {

        throw createError("Invalid " + field, 400)
    }

    const timezone = match[7]

    if (timezone !== "Z") {

        const offsetHour = Number(timezone.slice(1, 3))
        const offsetMinute = Number(timezone.slice(4, 6))

        if (
            offsetHour > 14 ||
            offsetMinute > 59 ||
            (offsetHour === 14 && offsetMinute !== 0)
        ) {

            throw createError(
                "Invalid timezone for " + field,
                400
            )
        }
    }

    const date = new Date(value)

    if (Number.isNaN(date.getTime())) {

        throw createError("Invalid " + field, 400)
    }

    return date
}


// ==================== SCHEDULE VALIDATION ====================

const validateSchedule = (
    scheduledPickupAt,
    expectedDeliveryAt
) => {

    const pickupDate = validateDateTime(
        scheduledPickupAt,
        "scheduled pickup date"
    )

    const deliveryDate = validateDateTime(
        expectedDeliveryAt,
        "expected delivery date"
    )

    if (pickupDate.getTime() < Date.now()) {

        throw createError(
            "Scheduled pickup cannot be in the past",
            400
        )
    }

    if (deliveryDate <= pickupDate) {

        throw createError(
            "Expected delivery must be after scheduled pickup",
            400
        )
    }

    return {
        scheduledPickupAt: pickupDate,
        expectedDeliveryAt: deliveryDate
    }
}


// ==================== PRIORITY VALIDATION ====================

const validatePriority = (priority) => {

    if (!deliveryPriorities.includes(priority)) {

        throw createError("Invalid delivery priority", 400)
    }

    return priority
}


// ==================== COMPLETE DELIVERY VALIDATION ====================

const validateCreateDelivery = (data) => {

    validateFields(data, deliveryFields)

    const {
        customerId,
        pickupAddress,
        deliveryAddress,
        packageDetails,
        scheduledPickupAt,
        expectedDeliveryAt,
        priority = "normal",
        specialInstructions = ""
    } = data

    return {

        customerId: validateObjectId(
            customerId,
            "customer ID"
        ),

        pickupAddress: validateAddress(
            pickupAddress,
            "pickup"
        ),

        deliveryAddress: validateAddress(
            deliveryAddress,
            "delivery"
        ),

        packageDetails: validatePackageDetails(
            packageDetails
        ),

        ...validateSchedule(
            scheduledPickupAt,
            expectedDeliveryAt
        ),

        priority: validatePriority(priority),

        specialInstructions: validateString(
            specialInstructions,
            "special instructions",
            1000,
            true
        )
    }
}


// ==================== EXPORTS ====================

module.exports = {
    validateFields,
    validateString,
    validateObjectId,
    validatePhone,
    validatePostalCode,
    validateLocation,
    validateAddress,
    validatePackageDetails,
    validateDateTime,
    validateSchedule,
    validatePriority,
    validateCreateDelivery
}
