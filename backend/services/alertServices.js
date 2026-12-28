const mongoose = require("mongoose")

const Alert = require("../models/alertModel")
const User = require("../models/userModel")
const Company = require("../models/companyModel")

const createError = require("../utils/createError")


const MANAGEMENT_ROLES = [
    "company_admin",
    "dispatcher"
]

const MANUALLY_RESOLVABLE_TYPES = [
    "trip_failed",
    "delivery_failed"
]


// ==================== VALIDATION ====================

const validateAlertId = id => {

    if (!mongoose.isObjectIdOrHexString(id)) {

        throw createError("Invalid alert ID", 400)
    }
}


const validateFields = (data, allowedFields) => {

    if (!data || typeof data !== "object" || Array.isArray(data)) {

        throw createError("Invalid request data", 400)
    }

    const invalidFields = Object.keys(data).filter(
        field => !allowedFields.includes(field)
    )

    if (invalidFields.length) {

        throw createError(
            `Unsupported fields: ${invalidFields.join(", ")}`,
            400
        )
    }
}


const validateResolutionReason = data => {

    validateFields(data, ["resolutionReason"])

    if (
        typeof data.resolutionReason !== "string" ||
        !data.resolutionReason.trim()
    ) {

        throw createError("Resolution reason is required", 400)
    }

    const reason = data.resolutionReason.trim()

    if (reason.length > 500) {

        throw createError(
            "Resolution reason cannot exceed 500 characters",
            400
        )
    }

    return reason
}


// ==================== MANAGEMENT ACCESS ====================

const verifyManagementAccess = async (
    companyId,
    userId,
    session = null
) => {

    if (
        !mongoose.isObjectIdOrHexString(companyId) ||
        !mongoose.isObjectIdOrHexString(userId)
    ) {

        throw createError("Company access required", 403)
    }

    const userQuery = User.findOne({

        _id: userId,

        companyId,

        isActive: true,

        role: {
            $in: MANAGEMENT_ROLES
        }

    }).select("_id role companyId")

    if (session) userQuery.session(session)

    const user = await userQuery

    if (!user) {

        throw createError("Access denied", 403)
    }

    const companyQuery = Company.exists({

        _id: companyId,

        isActive: true
    })

    if (session) companyQuery.session(session)

    if (!(await companyQuery)) {

        throw createError("Company is inactive", 403)
    }

    return user
}


// ==================== PAGINATION ====================

const parsePositiveInteger = (
    value,
    defaultValue,
    field,
    maxValue
) => {

    if (value === undefined) return defaultValue

    if (
        typeof value !== "string" ||
        !/^[1-9]\d*$/.test(value)
    ) {

        throw createError(`${field} must be a positive integer`, 400)
    }

    const number = Number(value)

    if (!Number.isSafeInteger(number) || number > maxValue) {

        throw createError(`Invalid ${field}`, 400)
    }

    return number
}


// ==================== FILTER VALIDATION ====================

const validateEnum = (field, value) => {

    const allowedValues = Alert.schema.path(field).enumValues

    if (
        typeof value !== "string" ||
        !allowedValues.includes(value)
    ) {

        throw createError(`Invalid ${field}`, 400)
    }
}


const parseDate = (value, field) => {

    if (
        typeof value !== "string" ||
        !/^\d{4}-\d{2}-\d{2}$/.test(value)
    ) {

        throw createError(
            `${field} must use YYYY-MM-DD format`,
            400
        )
    }

    const date = new Date(`${value}T00:00:00.000Z`)

    if (
        Number.isNaN(date.getTime()) ||
        date.toISOString().slice(0, 10) !== value
    ) {

        throw createError(`Invalid ${field}`, 400)
    }

    return date
}


const escapeRegex = value => {

    return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
}


// ==================== BUILD ALERT FILTER ====================

const buildAlertFilter = (companyId, query) => {

    validateFields(query, [

        "status",
        "severity",
        "type",
        "resourceType",
        "resourceId",
        "search",
        "from",
        "to",
        "page",
        "limit"
    ])

    const filter = { companyId }

    const enumFields = [
        "status",
        "severity",
        "type",
        "resourceType"
    ]

    for (const field of enumFields) {

        if (query[field] !== undefined) {

            validateEnum(field, query[field])

            filter[field] = query[field]
        }
    }

    if (query.resourceId !== undefined) {

        if (!mongoose.isObjectIdOrHexString(query.resourceId)) {

            throw createError("Invalid resource ID", 400)
        }

        filter.resourceId = query.resourceId
    }

    if (query.search !== undefined) {

        if (
            typeof query.search !== "string" ||
            !query.search.trim() ||
            query.search.length > 100
        ) {

            throw createError("Invalid search value", 400)
        }

        const search = escapeRegex(query.search.trim())

        filter.$or = [

            {
                title: {
                    $regex: search,
                    $options: "i"
                }
            },

            {
                message: {
                    $regex: search,
                    $options: "i"
                }
            }
        ]
    }

    if (query.from !== undefined || query.to !== undefined) {

        filter.createdAt = {}

        if (query.from !== undefined) {

            filter.createdAt.$gte = parseDate(query.from, "from")
        }

        if (query.to !== undefined) {

            const endDate = parseDate(query.to, "to")

            endDate.setUTCDate(endDate.getUTCDate() + 1)

            filter.createdAt.$lt = endDate
        }

        if (
            filter.createdAt.$gte &&
            filter.createdAt.$lt &&
            filter.createdAt.$gte >= filter.createdAt.$lt
        ) {

            throw createError("Invalid date range", 400)
        }
    }

    return filter
}


// ==================== GET ALL ALERTS ====================

const getAllAlertsService = async (
    companyId,
    userId,
    query = {}
) => {

    await verifyManagementAccess(companyId, userId)

    const filter = buildAlertFilter(companyId, query)

    const page = parsePositiveInteger(
        query.page, 1, "page", 100000
    )

    const limit = parsePositiveInteger(
        query.limit, 20, "limit", 100
    )

    const [alerts, totalAlerts] = await Promise.all([

        Alert.find(filter)

            .sort({
                createdAt: -1,
                _id: -1
            })

            .skip((page - 1) * limit)

            .limit(limit)

            .lean(),

        Alert.countDocuments(filter)
    ])

    const totalPages = Math.ceil(totalAlerts / limit)

    return {

        alerts,

        pagination: {

            currentPage: page,

            limit,

            totalAlerts,

            totalPages,

            hasNextPage: page < totalPages,

            hasPreviousPage: page > 1
        }
    }
}


// ==================== GET ALERT BY ID ====================

const getAlertByIdService = async (
    companyId,
    userId,
    alertId
) => {

    await verifyManagementAccess(companyId, userId)

    validateAlertId(alertId)

    const alert = await Alert.findOne({

        _id: alertId,

        companyId

    }).lean()

    if (!alert) {

        throw createError("Alert not found", 404)
    }

    return alert
}


// ==================== TRANSACTION ====================

const runAlertTransaction = async callback => {

    const session = await mongoose.startSession()

    try {

        return await session.withTransaction(

            () => callback(session),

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


// ==================== ACKNOWLEDGE ALERT ====================

const acknowledgeAlertService = async (
    companyId,
    userId,
    alertId,
    data = {}
) => {

    validateAlertId(alertId)

    validateFields(data, [])

    return await runAlertTransaction(async session => {

        const user = await verifyManagementAccess(
            companyId, userId, session
        )

        const alert = await Alert.findOne({

            _id: alertId,
            companyId

        }).session(session)

        if (!alert) {

            throw createError("Alert not found", 404)
        }

        if (alert.status === "resolved") {

            throw createError(
                "Resolved alerts cannot be acknowledged",
                409
            )
        }

        if (alert.status === "acknowledged") {

            return {
                changed: false,
                alert
            }
        }

        alert.status = "acknowledged"

        alert.acknowledgedBy = user._id

        alert.acknowledgedAt = new Date()

        await alert.save({ session })

        return {
            changed: true,
            alert
        }
    })
}


// ==================== RESOLVE ALERT ====================

const resolveAlertService = async (
    companyId,
    userId,
    alertId,
    data
) => {

    validateAlertId(alertId)

    const resolutionReason = validateResolutionReason(data)

    return await runAlertTransaction(async session => {

        const user = await verifyManagementAccess(
            companyId, userId, session
        )

        const alert = await Alert.findOne({

            _id: alertId,
            companyId

        }).session(session)

        if (!alert) {

            throw createError("Alert not found", 404)
        }

        if (alert.status === "resolved") {

            return {
                changed: false,
                alert
            }
        }

        if (!MANUALLY_RESOLVABLE_TYPES.includes(alert.type)) {

            throw createError(
                "This alert requires automatic resolution after the underlying condition is cleared",
                409
            )
        }

        if (alert.status !== "acknowledged") {

            throw createError(
                "Alert must be acknowledged before resolution",
                409
            )
        }

        alert.status = "resolved"

        alert.resolvedBy = user._id

        alert.resolvedAt = new Date()

        alert.resolutionReason = resolutionReason

        await alert.save({ session })

        return {
            changed: true,
            alert
        }
    })
}


// ==================== EXPORTS ====================

module.exports = {

    getAllAlertsService,

    getAlertByIdService,

    acknowledgeAlertService,

    resolveAlertService
}