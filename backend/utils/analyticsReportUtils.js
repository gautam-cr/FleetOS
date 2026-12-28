const mongoose = require("mongoose")

const User = require("../models/userModel")
const Company = require("../models/companyModel")

const createError = require("./createError")


const DAY_MS = 24 * 60 * 60 * 1000

const IST_OFFSET_MS = 330 * 60 * 1000

const MAX_REPORT_DAYS = 366


// ==================== QUERY VALIDATION ====================

const validateQueryFields = (query, allowedFields) => {

    if (
        !query ||
        typeof query !== "object" ||
        Array.isArray(query)
    ) {

        throw createError("Invalid query parameters", 400)
    }

    const invalidFields = Object.keys(query).filter(

        field => !allowedFields.includes(field)
    )

    if (invalidFields.length) {

        throw createError(

            `Unsupported query parameters: ${invalidFields.join(", ")}`,

            400
        )
    }
}


// ==================== DATE VALIDATION ====================

const parseCalendarDate = (value, field) => {

    if (
        typeof value !== "string" ||
        !/^\d{4}-\d{2}-\d{2}$/.test(value)
    ) {

        throw createError(

            `${field} must use YYYY-MM-DD format`,

            400
        )
    }

    const date = new Date(
        `${value}T00:00:00.000Z`
    )

    if (
        Number.isNaN(date.getTime()) ||
        date.toISOString().slice(0, 10) !== value
    ) {

        throw createError(`Invalid ${field}`, 400)
    }

    return date
}


// ==================== ANALYTICS DATE RANGE ====================

const getAnalyticsPeriod = (
    query = {},
    asOf = new Date()
) => {

    const localNow = new Date(

        asOf.getTime() + IST_OFFSET_MS
    )

    const todayString =
        localNow.toISOString().slice(0, 10)

    const today = parseCalendarDate(

        todayString,

        "today"
    )

    let fromDate

    let toDate

    if (
        query.from === undefined &&
        query.to === undefined
    ) {

        toDate = new Date(today)

        fromDate = new Date(

            today.getTime() - 29 * DAY_MS
        )

    } else {

        if (
            query.from === undefined ||
            query.to === undefined
        ) {

            throw createError(

                "Both from and to dates are required",

                400
            )
        }

        fromDate = parseCalendarDate(

            query.from,

            "from"
        )

        toDate = parseCalendarDate(

            query.to,

            "to"
        )
    }

    if (fromDate > toDate) {

        throw createError(

            "From date cannot be after to date",

            400
        )
    }

    if (toDate > today) {

        throw createError(

            "Future reporting dates are not allowed",

            400
        )
    }

    const days =

        (toDate.getTime() - fromDate.getTime()) /
        DAY_MS + 1

    if (days > MAX_REPORT_DAYS) {

        throw createError(

            "Reporting period cannot exceed 366 days",

            400
        )
    }

    return {

        from: fromDate.toISOString().slice(0, 10),

        to: toDate.toISOString().slice(0, 10),

        days,

        startAt: new Date(

            fromDate.getTime() - IST_OFFSET_MS
        ),

        endExclusiveAt: new Date(

            toDate.getTime() + DAY_MS - IST_OFFSET_MS
        )
    }
}


// ==================== SAFE CALCULATIONS ====================

const roundTwoDecimals = value => {

    return Math.round(value * 100) / 100
}


const calculatePercentage = (
    numerator,
    denominator
) => {

    if (denominator === 0) {

        return null
    }

    return roundTwoDecimals(

        numerator / denominator * 100
    )
}


const millisecondsToMinutes = value => {

    if (value === null || value === undefined) {

        return null
    }

    return roundTwoDecimals(
        value / 60000
    )
}


// ==================== MANAGEMENT ANALYTICS SNAPSHOT ====================

const runCompanyAnalyticsSnapshot = async (

    companyId,

    userId,

    callback
) => {

    if (

        !mongoose.isObjectIdOrHexString(companyId) ||

        !mongoose.isObjectIdOrHexString(userId)

    ) {

        throw createError("Invalid company access", 403)
    }

    const tenantId = new mongoose.Types.ObjectId(

        companyId.toString()
    )

    const actorId = new mongoose.Types.ObjectId(

        userId.toString()
    )

    const session = await mongoose.startSession()

    try {

        return await session.withTransaction(

            async () => {

                const manager = await User.exists({

                    _id: actorId,

                    companyId: tenantId,

                    isActive: true,

                    role: {

                        $in: [

                            "company_admin",

                            "dispatcher"
                        ]
                    }

                }).session(session)

                if (!manager) {

                    throw createError("Access denied", 403)
                }

                const company = await Company.findOne({

                    _id: tenantId,

                    isActive: true

                })

                    .select("name")

                    .session(session)

                    .lean()

                if (!company) {

                    throw createError(

                        "Company is inactive",

                        403
                    )
                }

                return await callback({

                    companyId: tenantId,

                    company,

                    session,

                    asOf: new Date()
                })
            },

            {

                readPreference: "primary",

                readConcern: {

                    level: "snapshot"
                },

                writeConcern: {

                    w: "majority"
                }
            }
        )

    } finally {

        await session.endSession()
    }
}


// ==================== EXPORTS ====================

module.exports = {

    validateQueryFields,

    getAnalyticsPeriod,

    roundTwoDecimals,

    calculatePercentage,

    millisecondsToMinutes,

    runCompanyAnalyticsSnapshot
}