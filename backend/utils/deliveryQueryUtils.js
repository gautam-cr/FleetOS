
const createError = require("./createError")

const {
    validateObjectId,
    validateString
} = require("./deliveryValidationUtils")


// ==================== CONSTANTS ====================

const deliveryStatuses = [
    "created",
    "assigned",
    "in_transit",
    "arrived",
    "delivered",
    "cancelled",
    "failed"
]

const deliveryPriorities = [
    "low",
    "normal",
    "high",
    "urgent"
]

const commonQueryFields = [
    "search",
    "status",
    "priority",
    "pickupFrom",
    "pickupTo",
    "sort",
    "page",
    "limit"
]

const employeeQueryFields = [
    ...commonQueryFields,
    "customerId",
    "driverId",
    "vehicleId",
    "isAssigned"
]

const sortOptions = {

    newest: {
        createdAt: -1,
        _id: -1
    },

    oldest: {
        createdAt: 1,
        _id: 1
    },

    pickup_asc: {
        scheduledPickupAt: 1,
        _id: 1
    },

    pickup_desc: {
        scheduledPickupAt: -1,
        _id: -1
    },

    delivery_asc: {
        expectedDeliveryAt: 1,
        _id: 1
    },

    delivery_desc: {
        expectedDeliveryAt: -1,
        _id: -1
    },

    weight_asc: {
        "packageDetails.weightKg": 1,
        _id: 1
    },

    weight_desc: {
        "packageDetails.weightKg": -1,
        _id: -1
    }
}


// ==================== ESCAPE SEARCH REGEX ====================

const escapeRegex = (value) => {

    return value.replace(
        /[.*+?^${}()|[\]\\]/g,
        "\\$&"
    )
}


// ==================== VALIDATE POSITIVE INTEGER ====================

const validatePositiveInteger = (
    value,
    field,
    max
) => {

    if (
        typeof value !== "string" ||
        !/^[1-9]\d*$/.test(value) ||
        !Number.isSafeInteger(Number(value)) ||
        Number(value) > max
    ) {

        throw createError(
            `Invalid ${field}`,
            400
        )
    }

    return Number(value)
}


// ==================== VALIDATE BOOLEAN ====================

const validateBoolean = (value, field) => {

    if (value === "true") {
        return true
    }

    if (value === "false") {
        return false
    }

    throw createError(
        `Invalid ${field}. Use true or false`,
        400
    )
}


// ==================== VALIDATE DATE ====================

const validateDate = (value, field) => {

    if (
        typeof value !== "string" ||
        !/^\d{4}-\d{2}-\d{2}$/.test(value)
    ) {

        throw createError(
            `Invalid ${field}. Use YYYY-MM-DD`,
            400
        )
    }

    const date = new Date(
        `${value}T00:00:00.000Z`
    )

    if (
        Number.isNaN(date.getTime()) ||
        date.toISOString().slice(0, 10) !== value ||
        Number(value.slice(0, 4)) < 2000
    ) {

        throw createError(
            `Invalid ${field}`,
            400
        )
    }

    return value
}


// ==================== CONVERT IST DATE ====================

const getISTDayStart = (value) => {

    return new Date(
        `${value}T00:00:00+05:30`
    )
}

const getISTNextDayStart = (value) => {

    const date = getISTDayStart(value)

    return new Date(
        date.getTime() + 24 * 60 * 60 * 1000
    )
}


// ==================== BUILD DELIVERY QUERY ====================

const buildDeliveryQuery = (
    companyId,
    query = {},
    customerUserId = null
) => {

    const isCustomer = customerUserId !== null

    const allowedFields = isCustomer

        ? commonQueryFields

        : employeeQueryFields

    const invalidFields = Object.keys(query).filter(
        key => !allowedFields.includes(key)
    )

    if (invalidFields.length > 0) {

        throw createError(
            "Invalid query parameters: " +
            invalidFields.join(", "),
            400
        )
    }


    // ==================== BASE TENANT FILTER ====================

    const filter = {
        companyId: companyId
    }

    if (isCustomer) {

        filter.customerId = customerUserId
    }

    const conditions = []


    // ==================== SEARCH ====================

    if (query.search !== undefined) {

        const search = validateString(
            query.search,
            "search",
            100
        )

        const searchRegex = new RegExp(
            escapeRegex(search),
            "i"
        )

        const searchConditions = [

            {
                trackingNumber: searchRegex
            },

            {
                "pickupAddress.city": searchRegex
            },

            {
                "deliveryAddress.city": searchRegex
            },

            {
                "packageDetails.description": searchRegex
            }
        ]

        if (!isCustomer) {

            searchConditions.push(

                {
                    "pickupAddress.contactName":
                        searchRegex
                },

                {
                    "deliveryAddress.contactName":
                        searchRegex
                },

                {
                    "pickupAddress.contactPhone":
                        searchRegex
                },

                {
                    "deliveryAddress.contactPhone":
                        searchRegex
                }
            )
        }

        conditions.push({
            $or: searchConditions
        })
    }


    // ==================== STATUS FILTER ====================

    if (query.status !== undefined) {

        if (!deliveryStatuses.includes(query.status)) {

            throw createError(
                "Invalid delivery status",
                400
            )
        }

        filter.status = query.status
    }


    // ==================== PRIORITY FILTER ====================

    if (query.priority !== undefined) {

        if (!deliveryPriorities.includes(query.priority)) {

            throw createError(
                "Invalid delivery priority",
                400
            )
        }

        filter.priority = query.priority
    }


    // ==================== EMPLOYEE FILTERS ====================

    if (!isCustomer) {

        if (query.customerId !== undefined) {

            validateObjectId(
                query.customerId,
                "customer ID"
            )

            filter.customerId = query.customerId
        }

        if (query.driverId !== undefined) {

            validateObjectId(
                query.driverId,
                "driver ID"
            )

            filter.assignedDriver = query.driverId
        }

        if (query.vehicleId !== undefined) {

            validateObjectId(
                query.vehicleId,
                "vehicle ID"
            )

            filter.assignedVehicle = query.vehicleId
        }

        if (query.isAssigned !== undefined) {

            const isAssigned = validateBoolean(
                query.isAssigned,
                "isAssigned"
            )

            if (isAssigned) {

                conditions.push({

                    assignedDriver: {
                        $ne: null
                    },

                    assignedVehicle: {
                        $ne: null
                    }
                })

            } else {

                conditions.push({

                    $or: [

                        {
                            assignedDriver: null
                        },

                        {
                            assignedVehicle: null
                        }
                    ]
                })
            }
        }
    }


    // ==================== PICKUP DATE FILTER ====================

    if (
        query.pickupFrom !== undefined ||
        query.pickupTo !== undefined
    ) {

        const pickupRange = {}

        if (query.pickupFrom !== undefined) {

            const pickupFrom = validateDate(
                query.pickupFrom,
                "pickupFrom"
            )

            pickupRange.$gte =
                getISTDayStart(pickupFrom)
        }

        if (query.pickupTo !== undefined) {

            const pickupTo = validateDate(
                query.pickupTo,
                "pickupTo"
            )

            pickupRange.$lt =
                getISTNextDayStart(pickupTo)
        }

        if (
            query.pickupFrom !== undefined &&
            query.pickupTo !== undefined &&
            query.pickupFrom > query.pickupTo
        ) {

            throw createError(
                "pickupFrom cannot be after pickupTo",
                400
            )
        }

        filter.scheduledPickupAt = pickupRange
    }


    // ==================== COMBINE CONDITIONS ====================

    if (conditions.length > 0) {

        filter.$and = conditions
    }


    // ==================== SORTING ====================

    const sortName = query.sort === undefined

        ? "newest"

        : query.sort

    if (
        typeof sortName !== "string" ||
        !Object.prototype.hasOwnProperty.call(
            sortOptions,
            sortName
        )
    ) {

        throw createError(
            "Invalid sorting option",
            400
        )
    }

    const sort = sortOptions[sortName]


    // ==================== PAGINATION ====================

    const currentPage = validatePositiveInteger(

        query.page === undefined
            ? "1"
            : query.page,

        "page",

        10000
    )

    const limit = validatePositiveInteger(

        query.limit === undefined
            ? "20"
            : query.limit,

        "limit",

        100
    )

    return {

        filter,

        sort,

        currentPage,

        limit,

        skip: (currentPage - 1) * limit
    }
}


// ==================== BUILD PAGINATION RESPONSE ====================

const buildPagination = (
    currentPage,
    limit,
    totalDeliveries
) => {

    const totalPages = Math.ceil(
        totalDeliveries / limit
    )

    return {

        currentPage,

        limit,

        totalDeliveries,

        totalPages,

        hasNextPage:
            currentPage < totalPages,

        hasPreviousPage:
            currentPage > 1
    }
}


// ==================== EXPORTS ====================

module.exports = {
    buildDeliveryQuery,
    buildPagination
}
