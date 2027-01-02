const {
    ADMIN,
    SUPER_ADMIN,
    id,
    string,
    bool,
    integer,
    date,
    dateTime,
    nullableId,
    enumOf,
    object,
    arrayOf,
    schemaRef,
    pathId,
    queryParameter,
    pagination,
    operation
} = require("../fleetHelpers")

const roles = enumOf(
    "super_admin",
    "company_admin",
    "dispatcher",
    "driver",
    "customer"
)

const outcome = enumOf(
    "success",
    "failure",
    "denied"
)

const actorType = enumOf(
    "user",
    "anonymous",
    "system"
)

const source = enumOf(
    "http",
    "socket",
    "worker",
    "script"
)

const resourceType = enumOf(
    "company",
    "user",
    "driver",
    "vehicle",
    "delivery",
    "trip",
    "trip_route",
    "alert",
    "notification"
)

const reasonCode = enumOf(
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
)

const uuid = {
    type: "string",
    format: "uuid"
}

const nullableEnum = schema => ({
    ...schema,
    nullable: true,
    enum: [...schema.enum, null]
})

const nullableString = {
    type: "string",
    nullable: true
}

const schemas = {

    AuditLogDetails: object({

        previousRole: roles,
        newRole: roles,

        previousStatus: string,
        newStatus: string,

        previousIsActive: bool,
        newIsActive: bool,

        reportType: enumOf(
            "overview",
            "deliveries",
            "trips",
            "fleet",
            "drivers",
            "routes",
            "trends"
        ),

        reportFormat: enumOf(
            "json",
            "csv"
        ),

        itemCount: integer

    }, [], true),

    AuditLogEntry: object({

        _id: id,

        eventId: uuid,

        scope: enumOf(
            "tenant",
            "platform"
        ),

        companyId: nullableId,

        actorType,

        actorUserId: nullableId,

        actorRole: nullableEnum(roles),

        actorCompanyId: nullableId,

        action: string,

        outcome,

        reasonCode: nullableEnum(reasonCode),

        resourceType: nullableEnum(resourceType),

        resourceId: nullableId,

        source,

        requestId: {
            ...uuid,
            nullable: true
        },

        method: nullableEnum(
            enumOf(
                "GET",
                "POST",
                "PUT",
                "PATCH",
                "DELETE",
                "HEAD",
                "OPTIONS"
            )
        ),

        route: nullableString,

        statusCode: {
            type: "integer",
            minimum: 200,
            maximum: 599,
            nullable: true
        },

        details: schemaRef("AuditLogDetails"),

        createdAt: dateTime

    }, [], true),

    AuditLogPeriod: {

        ...object({

            from: date,
            to: date,
            days: integer,
            timeZone: enumOf("Asia/Kolkata")
        }),

        nullable: true
    },

    AuditLogPagination: {

        ...pagination("totalAuditLogs"),

        properties: {

            ...pagination(
                "totalAuditLogs"
            ).properties,

            offsetLimitReached: bool
        },

        required: [

            ...pagination(
                "totalAuditLogs"
            ).required,

            "offsetLimitReached"
        ]
    }
}

const filters = [

    queryParameter("page", "Page number", {
        type: "integer",
        minimum: 1,
        maximum: 1000,
        default: 1
    }),

    queryParameter("limit", "Page size", {
        type: "integer",
        minimum: 1,
        maximum: 100,
        default: 20
    }),

    queryParameter("sort", "Chronological order", {
        ...enumOf("newest", "oldest"),
        default: "newest"
    }),

    queryParameter(
        "action",
        "Audit action, for example trip.create",
        string
    ),

    queryParameter("outcome", "Action outcome", outcome),

    queryParameter("actorRole", "Actor role", roles),

    queryParameter("actorType", "Actor type", actorType),

    queryParameter(
        "actorUserId",
        "Actor user identifier",
        id
    ),

    queryParameter(
        "resourceType",
        "Resource type. Requires resourceId.",
        resourceType
    ),

    queryParameter(
        "resourceId",
        "Resource ID. Requires resourceType.",
        id
    ),

    queryParameter("requestId", "Request correlation ID", uuid),

    queryParameter("eventId", "Audit event UUID", uuid),

    queryParameter("reasonCode", "Failure reason", reasonCode),

    queryParameter("source", "Event source", source),

    queryParameter("statusCode", "HTTP status code", {
        type: "integer",
        minimum: 200,
        maximum: 599
    }),

    queryParameter(
        "from",
        "Start date in IST",
        date
    ),

    queryParameter(
        "to",
        "End date in IST",
        date
    )
]

const listProperties = {

    count: integer,

    auditLogs: arrayOf(
        schemaRef("AuditLogEntry")
    ),

    period: schemaRef("AuditLogPeriod"),

    asOf: dateTime,

    pagination: schemaRef("AuditLogPagination")
}

const op = (
    roles,
    operationId,
    summary,
    properties,
    options = {}
) => {

    const result = operation(
        "Audit Logs",
        roles,
        operationId,
        summary,
        properties,
        options
    )

    result.responses[200].headers = {

        "Cache-Control": {
            schema: {
                type: "string",
                example: "private, no-store"
            }
        }
    }

    return result
}

const paths = {

    "/api/audit-logs": {

        get: op(
            ADMIN,
            "getCompanyAuditLogs",
            "Get company audit history",
            listProperties,
            {
                message: true,

                parameters: filters,

                description:
                    "Restricted to the authenticated company. External administrator identities are redacted. Default date range is the last 30 calendar days, unless an exact event or request ID lookup is used."
            }
        )
    },

    "/api/audit-logs/{id}": {

        get: op(
            ADMIN,
            "getCompanyAuditLogById",
            "Get company audit event",
            {
                auditLog: schemaRef("AuditLogEntry")
            },
            {
                parameters: [
                    pathId("id", "Audit record ID")
                ]
            }
        )
    },

    "/api/audit-logs/platform": {

        get: op(
            SUPER_ADMIN,
            "getPlatformAuditLogs",
            "Get platform-wide audit history",
            listProperties,
            {
                message: true,

                parameters: [

                    ...filters,

                    queryParameter(
                        "scope",
                        "Audit event scope",
                        {
                            ...enumOf(
                                "all",
                                "tenant",
                                "platform"
                            ),
                            default: "all"
                        }
                    ),

                    queryParameter(
                        "companyId",
                        "Affected tenant. Cannot be used with platform-only scope.",
                        id
                    )
                ]
            }
        )
    },

    "/api/audit-logs/platform/{id}": {

        get: op(
            SUPER_ADMIN,
            "getPlatformAuditLogById",
            "Get platform audit event",
            {
                auditLog: schemaRef("AuditLogEntry")
            },
            {
                parameters: [
                    pathId("id", "Audit record ID")
                ]
            }
        )
    }
}

module.exports = { schemas, paths }