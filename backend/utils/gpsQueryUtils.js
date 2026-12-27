
const mongoose = require("mongoose")
const createError = require("./createError")

const allowedQueryFields = [
    "from",
    "to",
    "tripId",
    "page",
    "limit",
    "sort"
]


// ==================== VALIDATE OBJECT ID ====================

const validateObjectId = (value, field) => {

    if (!mongoose.isObjectIdOrHexString(value)) {

        throw createError(
            `Invalid ${field}`,
            400
        )
    }
}


// ==================== VALIDATE DATE ====================

const validateDate = (value, field) => {

    const pattern =
        /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.\d{1,3})?(?:Z|[+-]\d{2}:\d{2})$/

    const match = typeof value === "string"
        ? value.match(pattern)
        : null

    if (!match) {

        throw createError(
            `${field} must be a valid ISO timestamp with timezone`,
            400
        )
    }

    const year = Number(match[1])
    const month = Number(match[2])
    const day = Number(match[3])
    const hour = Number(match[4])
    const minute = Number(match[5])
    const second = Number(match[6])

    const leapYear =
        year % 4 === 0 &&
        (year % 100 !== 0 || year % 400 === 0)

    const daysInMonth = [
        31, leapYear ? 29 : 28, 31, 30,
        31, 30, 31, 31, 30, 31, 30, 31
    ]

    if (
        month < 1 ||
        month > 12 ||
        day < 1 ||
        day > daysInMonth[month - 1] ||
        hour > 23 ||
        minute > 59 ||
        second > 59
    ) {

        throw createError(
            `Invalid ${field} timestamp`,
            400
        )
    }

    const date = new Date(value)

    if (!Number.isFinite(date.getTime())) {

        throw createError(
            `Invalid ${field} timestamp`,
            400
        )
    }

    return date
}


// ==================== VALIDATE PAGINATION ====================

const validatePositiveInteger = (
    value,
    field,
    defaultValue,
    maxValue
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
        number > maxValue
    ) {

        throw createError(
            `${field} cannot exceed ${maxValue}`,
            400
        )
    }

    return number
}


// ==================== BUILD HISTORY QUERY ====================

const buildGPSHistoryQuery = (
    companyId,
    vehicleId,
    query
) => {

    validateObjectId(vehicleId, "vehicle ID")

    const unsupportedFields = Object.keys(query)
        .filter(field =>
            !allowedQueryFields.includes(field)
        )

    if (unsupportedFields.length > 0) {

        throw createError(
            `Unsupported query fields: ${unsupportedFields.join(", ")}`,
            400
        )
    }

    const filter = {

        companyId,

        vehicleId
    }


    // Trip filter.

    if (query.tripId !== undefined) {

        validateObjectId(
            query.tripId,
            "trip ID"
        )

        filter.tripId = query.tripId
    }


    // Date filters.

    if (
        query.from !== undefined ||
        query.to !== undefined
    ) {

        filter.recordedAt = {}

        if (query.from !== undefined) {

            filter.recordedAt.$gte =
                validateDate(query.from, "from")
        }

        if (query.to !== undefined) {

            filter.recordedAt.$lte =
                validateDate(query.to, "to")
        }

        if (
            filter.recordedAt.$gte &&
            filter.recordedAt.$lte &&
            filter.recordedAt.$gte >
            filter.recordedAt.$lte
        ) {

            throw createError(
                "from must not be later than to",
                400
            )
        }
    }


    // Pagination.

    const page = validatePositiveInteger(
        query.page,
        "page",
        1,
        10000
    )

    const limit = validatePositiveInteger(
        query.limit,
        "limit",
        50,
        100
    )

    const skip = (page - 1) * limit


    // Sorting.

    const sortValue = query.sort === undefined
        ? "oldest"
        : query.sort

    if (!["oldest", "newest"].includes(sortValue)) {

        throw createError(
            "sort must be oldest or newest",
            400
        )
    }

    const direction = sortValue === "oldest"
        ? 1
        : -1

    const sort = {

        recordedAt: direction,

        _id: direction
    }

    return {

        filter,

        page,

        limit,

        skip,

        sort,

        sortValue
    }
}


// ==================== BUILD PAGINATION RESPONSE ====================

const buildGPSPagination = (
    page,
    limit,
    totalRecords
) => {

    const totalPages =
        Math.ceil(totalRecords / limit)

    return {

        currentPage: page,

        limit,

        totalRecords,

        totalPages,

        hasNextPage: page < totalPages,

        hasPreviousPage:
            totalPages > 0 && page > 1
    }
}


// ==================== EXPORT ====================

module.exports = {

    validateObjectId,

    buildGPSHistoryQuery,

    buildGPSPagination
}
