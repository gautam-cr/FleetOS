const {
    id,
    string,
    bool,
    integer,
    dateTime,
    nullableId,
    nullableDateTime,
    enumOf,
    object,
    arrayOf,
    schemaRef,
    pathId,
    queryParameter,
    pagination,
    operation
} = require("../fleetHelpers")

const ROLES = [
    "company_admin",
    "dispatcher",
    "driver",
    "customer"
]

const notificationTypes = enumOf(
    "trip_assigned",
    "trip_started",
    "trip_completed",
    "trip_cancelled",
    "trip_failed",
    "delivery_assigned",
    "delivery_picked_up",
    "delivery_completed",
    "delivery_failed",
    "delivery_delayed",
    "route_deviation",
    "route_recovered",
    "geofence_entered",
    "geofence_exited",
    "gps_stale",
    "gps_recovered",
    "license_expiring",
    "license_expired",
    "vehicle_document_expiring",
    "vehicle_document_expired",
    "vehicle_maintenance_due"
)

const priority = enumOf(
    "low",
    "normal",
    "high",
    "critical"
)

const schemas = {

    Notification: object({

        _id: id,
        type: notificationTypes,
        title: string,
        message: string,
        priority,

        resourceType: enumOf(
            "trip",
            "delivery",
            "driver",
            "vehicle",
            "company",
            "user",
            "alert"
        ),

        resourceId: id,

        alertId: {
            ...nullableId,
            description: "Available only to authorized management"
        },

        isRead: bool,
        readAt: nullableDateTime,
        createdAt: dateTime,
        updatedAt: dateTime

    }, [
        "_id",
        "type",
        "title",
        "message",
        "priority",
        "resourceType",
        "resourceId",
        "isRead",
        "readAt",
        "createdAt",
        "updatedAt"
    ]),

    NotificationReadResult: object({
        _id: id,
        isRead: bool,
        readAt: dateTime
    }, ["_id", "isRead", "readAt"])
}

const op = (
    operationId,
    summary,
    properties,
    options = {}
) => operation(
    "Notifications",
    ROLES,
    operationId,
    summary,
    properties,
    {
        message: true,
        ...options
    }
)

const paths = {

    "/api/notifications": {

        get: op(
            "getNotifications",
            "Get own notifications",
            {
                count: integer,
                notifications: arrayOf(
                    schemaRef("Notification")
                ),
                pagination: pagination(
                    "totalNotifications"
                )
            },
            {
                description:
                    "Returns only notifications permitted by recipient ownership and current account permissions.",

                parameters: [

                    queryParameter("page", "Page number", {
                        type: "integer",
                        minimum: 1,
                        maximum: 10000,
                        default: 1
                    }),

                    queryParameter("limit", "Page size", {
                        type: "integer",
                        minimum: 1,
                        maximum: 100,
                        default: 20
                    }),

                    queryParameter(
                        "status",
                        "Read status",
                        {
                            ...enumOf("all", "read", "unread"),
                            default: "all"
                        }
                    ),

                    queryParameter(
                        "type",
                        "Notification type",
                        notificationTypes
                    ),

                    queryParameter(
                        "priority",
                        "Notification priority",
                        priority
                    )
                ]
            }
        )
    },

    "/api/notifications/unread-count": {

        get: op(
            "getUnreadCount",
            "Get unread notification count",
            {
                unreadCount: integer
            }
        )
    },

    "/api/notifications/read-all": {

        patch: op(
            "markAllNotificationsAsRead",
            "Mark all accessible notifications as read",
            {
                markedCount: integer,
                unreadCount: integer
            },
            {
                description:
                    "Idempotent operation. Does not accept request body fields or query parameters."
            }
        )
    },

    "/api/notifications/{id}/read": {

        patch: op(
            "markNotificationAsRead",
            "Mark an owned notification as read",
            {
                alreadyRead: bool,
                notification: schemaRef(
                    "NotificationReadResult"
                ),
                unreadCount: integer
            },
            {
                parameters: [
                    pathId("id", "Notification ID")
                ],

                description:
                    "Repeated requests return the current read state without marking the same notification again."
            }
        )
    }
}

module.exports = { schemas, paths }