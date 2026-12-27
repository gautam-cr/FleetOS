
const mongoose = require("mongoose")
const createError = require("./createError")


const tripStatuses = [
    "assigned",
    "in_progress",
    "completed",
    "cancelled",
    "failed"
]


const allowedFields = [
    "search",
    "status",
    "driverId",
    "vehicleId",
    "deliveryId",
    "isActive",
    "page",
    "limit",
    "sort"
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

    start_asc: {
        scheduledStartAt: 1,
        _id: 1
    },

    start_desc: {
        scheduledStartAt: -1,
        _id: -1
    },

    end_asc: {
        expectedEndAt: 1,
        _id: 1
    },

    end_desc: {
        expectedEndAt: -1,
        _id: -1
    },

    weight_asc: {
        totalWeightKg: 1,
        _id: 1
    },

    weight_desc: {
        totalWeightKg: -1,
        _id: -1
    }
}


// ==================== PAGINATION VALIDATION ====================

const validatePositiveInteger = (
    value,
    field,
    defaultValue,
    maximum
) => {

    if (value === undefined) {
        return defaultValue
    }

    if (
        typeof value !== "string" ||
        !/^[1-9]\d*$/.test(value)
    ) {

        throw createError(
            `${field} must be a positive integer`,
            400
        )
    }

    const number = Number(value)

    if (
        !Number.isSafeInteger(number) ||
        number > maximum
    ) {

        throw createError(
            `${field} must not exceed ${maximum}`,
            400
        )
    }

    return number
}


// ==================== OBJECT ID VALIDATION ====================

const validateObjectId = (value, field) => {

    if (
        typeof value !== "string" ||
        !mongoose.isObjectIdOrHexString(value)
    ) {

        throw createError(
            `Invalid ${field}`,
            400
        )
    }

    return new mongoose.Types.ObjectId(value)
}


// ==================== ESCAPE SEARCH REGEX ====================

const escapeRegex = value => {

    return value.replace(
        /[.*+?^${}()|[\]\\]/g,
        "\\$&"
    )
}


// ==================== BUILD TRIP QUERY ====================

const buildTripQuery = (companyId, query = {}) => {

    // Reject unsupported query parameters.

    for (const field of Object.keys(query)) {

        if (!allowedFields.includes(field)) {

            throw createError(
                `Unsupported query parameter: ${field}`,
                400
            )
        }

        if (typeof query[field] !== "string") {

            throw createError(
                `Invalid query parameter: ${field}`,
                400
            )
        }
    }


    // Mandatory tenant isolation.

    const filter = {
        companyId
    }


    // Search.

    if (query.search !== undefined) {

        const search = query.search.trim()

        if (!search || search.length > 100) {

            throw createError(
                "Search must contain 1 to 100 characters",
                400
            )
        }

        const searchRegex = new RegExp(
            escapeRegex(search),
            "i"
        )

        filter.$or = [

            {
                tripNumber: searchRegex
            },

            {
                notes: searchRegex
            }
        ]
    }


    // Trip status.

    if (query.status !== undefined) {

        if (!tripStatuses.includes(query.status)) {

            throw createError(
                "Invalid trip status",
                400
            )
        }

        filter.status = query.status
    }


    // Driver filter.

    if (query.driverId !== undefined) {

        filter.driverId = validateObjectId(
            query.driverId,
            "driverId"
        )
    }


    // Vehicle filter.

    if (query.vehicleId !== undefined) {

        filter.vehicleId = validateObjectId(
            query.vehicleId,
            "vehicleId"
        )
    }


    // Delivery filter.

    if (query.deliveryId !== undefined) {

        filter.deliveryIds = validateObjectId(
            query.deliveryId,
            "deliveryId"
        )
    }


    // Active trip filter.

    if (query.isActive !== undefined) {

        if (
            query.isActive !== "true" &&
            query.isActive !== "false"
        ) {

            throw createError(
                "isActive must be true or false",
                400
            )
        }

        filter.isActive =
            query.isActive === "true"
    }


    // Pagination.

    const currentPage = validatePositiveInteger(
        query.page,
        "page",
        1,
        10000
    )

    const limit = validatePositiveInteger(
        query.limit,
        "limit",
        20,
        100
    )

    const skip = (currentPage - 1) * limit


    // Sorting.

    const sortValue = query.sort === undefined
        ? "newest"
        : query.sort

    if (
        !Object.prototype.hasOwnProperty.call(
            sortOptions,
            sortValue
        )
    ) {

        throw createError(
            "Invalid trip sorting option",
            400
        )
    }

    return {

        filter,

        sort: sortOptions[sortValue],

        currentPage,

        limit,

        skip
    }
}


// ==================== BUILD PAGINATION ====================

const buildTripPagination = (
    currentPage,
    limit,
    totalTrips
) => {

    const totalPages = Math.ceil(
        totalTrips / limit
    )

    return {

        currentPage,

        limit,

        totalTrips,

        totalPages,

        hasNextPage:
            currentPage < totalPages,

        hasPreviousPage:
            currentPage > 1 && totalPages > 0
    }
}


// ==================== EXPORT ====================

module.exports = {

    buildTripQuery,

    buildTripPagination
}
