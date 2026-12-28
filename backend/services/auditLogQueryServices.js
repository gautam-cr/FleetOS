const mongoose = require("mongoose")

const AuditLog = require("../models/auditLogModel")
const User = require("../models/userModel")
const Company = require("../models/companyModel")

const createError = require("../utils/createError")

const {
    validateQueryFields,
    getAnalyticsPeriod
} = require("../utils/analyticsReportUtils")


// ==================== CONSTANTS ====================

const ROLES = [
    "super_admin",
    "company_admin",
    "dispatcher",
    "driver",
    "customer"
]

const OUTCOMES = [
    "success",
    "failure",
    "denied"
]

const ACTOR_TYPES = [
    "user",
    "anonymous",
    "system"
]

const SOURCES = [
    "http",
    "socket",
    "worker",
    "script"
]

const RESOURCE_TYPES = [
    "company",
    "user",
    "driver",
    "vehicle",
    "delivery",
    "trip",
    "trip_route",
    "alert",
    "notification"
]

const REASON_CODES = [
    "invalid_credentials",
    "invalid_token",
    "expired_token",
    "account_inactive",
    "company_inactive",
    "access_denied",
    "tenant_mismatch",
    "rate_limited",
    "invalid_input",
    "conflict",
    "not_found",
    "internal_error",
    "token_revoked",
    "token_reused",
    "role_changed",
    "origin_denied",
    "request_aborted",
    "other"
]

const ACTION_PATTERN =
    /^(auth|company|user|driver|vehicle|delivery|trip|gps|route|notification|alert|analytics|security|system)\.[a-z][a-z0-9_]{0,63}$/

const UUID_PATTERN =
    /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/

const MAX_LIMIT = 100
const MAX_PAGE = 1000
const MAX_OFFSET = 10000
const QUERY_TIMEOUT = 10000


// ==================== SAFE PROJECTION ====================

const SAFE_PROJECTION = [
    "_id",
    "eventId",
    "scope",
    "companyId",
    "actorType",
    "actorUserId",
    "actorRole",
    "actorCompanyId",
    "action",
    "outcome",
    "reasonCode",
    "resourceType",
    "resourceId",
    "source",
    "requestId",
    "method",
    "route",
    "statusCode",
    "details.previousRole",
    "details.newRole",
    "details.previousStatus",
    "details.newStatus",
    "details.previousIsActive",
    "details.newIsActive",
    "details.reportType",
    "details.reportFormat",
    "details.itemCount",
    "createdAt"
].join(" ")


// ==================== VALIDATION HELPERS ====================

const parseObjectId = (value, field) => {

    if (!mongoose.isObjectIdOrHexString(value)) {

        throw createError(`Invalid ${field}`, 400)
    }

    return new mongoose.Types.ObjectId(
        value.toString()
    )
}


const parseInteger = (
    value,
    fallback,
    field,
    maximum
) => {

    if (value === undefined) {

        return fallback
    }

    if (
        typeof value !== "string" ||
        !/^[1-9]\d*$/.test(value)
    ) {

        throw createError(`Invalid ${field}`, 400)
    }

    const number = Number(value)

    if (
        !Number.isSafeInteger(number) ||
        number > maximum
    ) {

        throw createError(`Invalid ${field}`, 400)
    }

    return number
}


const validateEnum = (value, allowed, field) => {

    if (
        typeof value !== "string" ||
        !allowed.includes(value)
    ) {

        throw createError(`Invalid ${field}`, 400)
    }

    return value
}


const validateUUID = (value, field) => {

    if (
        typeof value !== "string" ||
        !UUID_PATTERN.test(value)
    ) {

        throw createError(`Invalid ${field}`, 400)
    }

    return value
}


// ==================== AUTHORIZED SNAPSHOT ====================

const runAuditSnapshot = async (
    identity,
    callback
) => {

    if (
        !identity ||
        !mongoose.isObjectIdOrHexString(identity.userId)
    ) {

        throw createError("Access denied", 403)
    }

    const actorId = parseObjectId(
        identity.userId,
        "user ID"
    )

    const platform = identity.platform === true

    if (
        !platform &&
        !mongoose.isObjectIdOrHexString(identity.companyId)
    ) {

        throw createError("Company access required", 403)
    }

    if (
        platform &&
        identity.companyId != null
    ) {

        throw createError("Invalid platform access", 403)
    }

    const companyId = platform
        ? null
        : parseObjectId(identity.companyId, "company ID")

    const session = await mongoose.startSession()

    try {

        return await session.withTransaction(
            async () => {

                // Recheck authorization against the database.

                const actor = await User.exists({

                    _id: actorId,

                    role: platform
                        ? "super_admin"
                        : "company_admin",

                    companyId,

                    isActive: true

                })
                    .session(session)
                    .maxTimeMS(QUERY_TIMEOUT)

                if (!actor) {

                    throw createError("Access denied", 403)
                }

                if (!platform) {

                    const company = await Company.exists({

                        _id: companyId,

                        isActive: true

                    })
                        .session(session)
                        .maxTimeMS(QUERY_TIMEOUT)

                    if (!company) {

                        throw createError(
                            "Company is inactive",
                            403
                        )
                    }
                }

                return await callback({

                    session,

                    companyId,

                    platform,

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


// ==================== TENANT SCOPE ====================

const getScopeFilter = (context) => {

    if (context.platform) {

        return {

            scope: {
                $in: ["tenant", "platform"]
            }
        }
    }

    return {

        scope: "tenant",

        companyId: context.companyId
    }
}


// ==================== FILTER GENERATION ====================

const buildFilters = (query, context) => {

    const allowedFields = [

        "page",
        "limit",
        "sort",
        "action",
        "outcome",
        "actorRole",
        "actorType",
        "actorUserId",
        "resourceType",
        "resourceId",
        "requestId",
        "eventId",
        "reasonCode",
        "source",
        "statusCode",
        "from",
        "to"
    ]

    if (context.platform) {

        allowedFields.push(
            "scope",
            "companyId"
        )
    }

    validateQueryFields(
        query,
        allowedFields
    )

    const filter = {}

    // Platform filters

    if (context.platform) {

        const scope = query.scope === undefined
            ? "all"
            : validateEnum(
                query.scope,
                ["all", "tenant", "platform"],
                "scope"
            )

        if (scope !== "all") {

            filter.scope = scope
        }

        if (query.companyId !== undefined) {

            if (scope === "platform") {

                throw createError(
                    "Company filter requires tenant scope",
                    400
                )
            }

            filter.scope = "tenant"

            filter.companyId = parseObjectId(
                query.companyId,
                "company ID"
            )
        }
    }

    // Action

    if (query.action !== undefined) {

        if (
            typeof query.action !== "string" ||
            !ACTION_PATTERN.test(query.action)
        ) {

            throw createError("Invalid action", 400)
        }

        filter.action = query.action
    }

    // Enumerated filters

    const enumFilters = [

        ["outcome", OUTCOMES],

        ["actorRole", ROLES],

        ["actorType", ACTOR_TYPES],

        ["source", SOURCES],

        ["reasonCode", REASON_CODES]
    ]

    for (const [field, values] of enumFilters) {

        if (query[field] !== undefined) {

            filter[field] = validateEnum(
                query[field],
                values,
                field
            )
        }
    }

    // Actor

    if (query.actorUserId !== undefined) {

        filter.actorUserId = parseObjectId(
            query.actorUserId,
            "actor user ID"
        )

        // Tenant admins cannot search for private
        // platform administrator identities.

        if (!context.platform) {

            filter.actorCompanyId = context.companyId
        }
    }

    // Resource

    const hasResourceType =
        query.resourceType !== undefined

    const hasResourceId =
        query.resourceId !== undefined

    if (hasResourceType !== hasResourceId) {

        throw createError(
            "Resource type and resource ID are required together",
            400
        )
    }

    if (hasResourceType) {

        filter.resourceType = validateEnum(
            query.resourceType,
            RESOURCE_TYPES,
            "resource type"
        )

        filter.resourceId = parseObjectId(
            query.resourceId,
            "resource ID"
        )
    }

    // Correlation IDs

    if (query.requestId !== undefined) {

        filter.requestId = validateUUID(
            query.requestId,
            "request ID"
        )
    }

    if (query.eventId !== undefined) {

        filter.eventId = validateUUID(
            query.eventId,
            "event ID"
        )
    }

    // HTTP status

    if (query.statusCode !== undefined) {

        const statusCode = parseInteger(
            query.statusCode,
            null,
            "status code",
            599
        )

        if (statusCode < 200) {

            throw createError(
                "Invalid status code",
                400
            )
        }

        filter.statusCode = statusCode
    }

    // Date filtering

    const exactLookup =
        query.requestId !== undefined ||
        query.eventId !== undefined

    const explicitDates =
        query.from !== undefined ||
        query.to !== undefined

    let period = null

    filter.createdAt = {

        $lte: context.asOf
    }

    if (!exactLookup || explicitDates) {

        period = getAnalyticsPeriod(
            query,
            context.asOf
        )

        filter.createdAt.$gte = period.startAt

        filter.createdAt.$lt = period.endExclusiveAt
    }

    // Tenant restrictions cannot be overwritten
    // by user-supplied filtering parameters.

    return {

        filter: {

            $and: [

                getScopeFilter(context),

                filter
            ]
        },

        period: period
            ? {

                from: period.from,

                to: period.to,

                days: period.days,

                timeZone: "Asia/Kolkata"
            }
            : null
    }
}


// ==================== SAFE SERIALIZATION ====================

const sanitizeAuditLog = (log, platform) => {

    if (!platform) {

        const externalActor =
            log.actorType === "user" &&
            (
                log.actorCompanyId == null ||
                String(log.actorCompanyId) !==
                String(log.companyId)
            )

        if (externalActor) {

            log.actorUserId = null

            log.actorCompanyId = null
        }
    }

    return log
}


// ==================== GET AUDIT LOGS ====================

const getAuditLogsService = async (
    identity,
    query = {}
) => {

    return await runAuditSnapshot(
        identity,
        async context => {

            const {

                filter,

                period

            } = buildFilters(
                query,
                context
            )

            const page = parseInteger(
                query.page,
                1,
                "page",
                MAX_PAGE
            )

            const limit = parseInteger(
                query.limit,
                20,
                "limit",
                MAX_LIMIT
            )

            const offset = (page - 1) * limit

            if (offset > MAX_OFFSET) {

                throw createError(
                    "Pagination offset exceeded. Narrow your filters.",
                    400
                )
            }

            const sort = query.sort === undefined
                ? "newest"
                : validateEnum(
                    query.sort,
                    ["newest", "oldest"],
                    "sort"
                )

            const direction =
                sort === "newest" ? -1 : 1

            const totalAuditLogs =
                await AuditLog.countDocuments(filter)

                    .session(context.session)

                    .maxTimeMS(QUERY_TIMEOUT)

            const logs = await AuditLog.find(filter)

                .select(SAFE_PROJECTION)

                .sort({

                    createdAt: direction,

                    _id: direction
                })

                .skip(offset)

                .limit(limit)

                .session(context.session)

                .maxTimeMS(QUERY_TIMEOUT)

                .lean()

            const auditLogs = logs.map(log =>
                sanitizeAuditLog(
                    log,
                    context.platform
                )
            )

            const totalPages =
                Math.ceil(totalAuditLogs / limit)

            const moreResults =
                page < totalPages

            const nextPageAllowed =
                page < MAX_PAGE &&
                page * limit <= MAX_OFFSET

            return {

                count: auditLogs.length,

                auditLogs,

                period,

                asOf: context.asOf,

                pagination: {

                    currentPage: page,

                    limit,

                    totalAuditLogs,

                    totalPages,

                    hasNextPage:
                        moreResults && nextPageAllowed,

                    hasPreviousPage:
                        page > 1,

                    offsetLimitReached:
                        moreResults && !nextPageAllowed
                }
            }
        }
    )
}


// ==================== GET AUDIT LOG BY ID ====================

const getAuditLogByIdService = async (
    identity,
    id,
    query = {}
) => {

    validateQueryFields(query, [])

    const auditLogId = parseObjectId(
        id,
        "audit log ID"
    )

    return await runAuditSnapshot(
        identity,
        async context => {

            const log = await AuditLog.findOne({

                $and: [

                    getScopeFilter(context),

                    { _id: auditLogId }
                ]
            })

                .select(SAFE_PROJECTION)

                .session(context.session)

                .maxTimeMS(QUERY_TIMEOUT)

                .lean()

            if (!log) {

                throw createError(
                    "Audit log not found",
                    404
                )
            }

            return sanitizeAuditLog(
                log,
                context.platform
            )
        }
    )
}


module.exports = {

    getAuditLogsService,

    getAuditLogByIdService
}