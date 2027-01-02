const {
    OPERATIONS,
    id,
    string,
    bool,
    integer,
    date,
    dateTime,
    nullableId,
    nullableDateTime,
    timestamps,
    enumOf,
    object,
    arrayOf,
    schemaRef,
    pathId,
    queryParameter,
    pagination,
    operation
} = require("../fleetHelpers")

const alertType = enumOf(
    "route_deviation",
    "gps_stale",
    "delivery_delayed",
    "trip_failed",
    "delivery_failed",
    "license_expiring",
    "license_expired",
    "vehicle_document_expiring",
    "vehicle_document_expired",
    "vehicle_maintenance_due"
)

const severity = enumOf(
    "low",
    "medium",
    "high",
    "critical"
)

const status = enumOf(
    "open",
    "acknowledged",
    "resolved"
)

const resourceType = enumOf(
    "trip",
    "delivery",
    "driver",
    "vehicle"
)

const schemas = {

    OperationalAlert: object({

        _id: id,
        companyId: id,
        type: alertType,
        title: string,
        message: string,
        severity,
        status,
        resourceType,
        resourceId: id,
        deduplicationKey: string,
        sourceEventId: nullableId,

        metadata: {
            type: "object",
            additionalProperties: true
        },

        triggerCount: {
            type: "integer",
            minimum: 1
        },

        firstTriggeredAt: dateTime,
        lastTriggeredAt: dateTime,
        acknowledgedBy: nullableId,
        acknowledgedAt: nullableDateTime,
        resolvedBy: nullableId,
        resolvedAt: nullableDateTime,
        resolutionReason: string,

        ...timestamps
    }),

    ResolveAlertRequest: object({

        resolutionReason: {
            type: "string",
            minLength: 1,
            maxLength: 500
        }

    }, ["resolutionReason"], true)
}

const op = (
    operationId,
    summary,
    properties,
    options = {}
) => operation(
    "Alerts",
    OPERATIONS,
    operationId,
    summary,
    properties,
    options
)

const paths = {

    "/api/alerts": {

        get: op(
            "getAllAlerts",
            "List company operational alerts",
            {
                count: integer,
                alerts: arrayOf(
                    schemaRef("OperationalAlert")
                ),
                pagination: pagination("totalAlerts")
            },
            {
                message: true,

                parameters: [

                    queryParameter("status", "Alert status", status),

                    queryParameter("severity", "Severity", severity),

                    queryParameter("type", "Alert type", alertType),

                    queryParameter(
                        "resourceType",
                        "Resource type",
                        resourceType
                    ),

                    queryParameter(
                        "resourceId",
                        "Resource identifier",
                        id
                    ),

                    queryParameter("search", "Search title or message", {
                        type: "string",
                        maxLength: 100
                    }),

                    queryParameter(
                        "from",
                        "First creation date in UTC",
                        date
                    ),

                    queryParameter(
                        "to",
                        "Last creation date in UTC",
                        date
                    ),

                    queryParameter("page", "Page number", {
                        type: "integer",
                        minimum: 1,
                        maximum: 100000,
                        default: 1
                    }),

                    queryParameter("limit", "Page size", {
                        type: "integer",
                        minimum: 1,
                        maximum: 100,
                        default: 20
                    })
                ]
            }
        )
    },

    "/api/alerts/{id}": {

        get: op(
            "getAlertById",
            "Get company alert details",
            {
                alert: schemaRef("OperationalAlert")
            },
            {
                parameters: [
                    pathId("id", "Alert ID")
                ]
            }
        )
    },

    "/api/alerts/{id}/acknowledge": {

        patch: op(
            "acknowledgeAlert",
            "Acknowledge an operational alert",
            {
                changed: bool,
                alert: schemaRef("OperationalAlert")
            },
            {
                message: true,

                parameters: [
                    pathId("id", "Alert ID")
                ],

                description:
                    "Open alerts become acknowledged. Repeated acknowledgment is idempotent."
            }
        )
    },

    "/api/alerts/{id}/resolve": {

        patch: op(
            "resolveAlert",
            "Resolve an acknowledged operational alert",
            {
                changed: bool,
                alert: schemaRef("OperationalAlert")
            },
            {
                message: true,

                parameters: [
                    pathId("id", "Alert ID")
                ],

                body: schemaRef("ResolveAlertRequest"),

                description:
                    "Only acknowledged trip_failed and delivery_failed alerts support manual resolution. Other alert types require automatic resolution after the underlying condition clears."
            }
        )
    }
}

module.exports = { schemas, paths }