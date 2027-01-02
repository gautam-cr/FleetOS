const managementRoles = ["company_admin", "dispatcher"]

const routeEventFields = [
    "eventId",
    "companyId",
    "tripId",
    "tripNumber",
    "driverId",
    "vehicleId",
    "gpsLocationId",
    "routeVersion",
    "eventType",
    "geofenceId",
    "deliveryId",
    "geofenceType",
    "previousState",
    "currentState",
    "distanceMeters",
    "recordedAt",
    "emittedAt"
]

module.exports = {
    namespace: "/",
    path: "/socket.io/",

    authentication: {
        type: "JWT",
        location: "handshake.auth.token",
        description: "Raw access token without Bearer prefix"
    },

    rooms: {
        user: "user:{userId}",
        company: "company:{companyId}",
        management: "company:{companyId}:management",
        clientManaged: false
    },

    events: {

        "socket:ready": {
            audience: "Authenticated socket",
            fields: [
                "success",
                "message",
                "socketId",
                "user",
                "rooms",
                "expiresAt"
            ]
        },

        "auth:expired": {
            audience: "Expired authenticated socket",
            fields: ["message", "code"],
            code: "TOKEN_EXPIRED"
        },

        "auth:revoked": {
            audience: "Socket whose access has been revoked",
            fields: ["message", "code"],
            code: "ACCESS_REVOKED"
        },

        "gps:location": {
            audience: "Authorized company management",
            roles: managementRoles,
            fields: [
                "gpsLocationId",
                "companyId",
                "driverId",
                "vehicleId",
                "tripId",
                "latitude",
                "longitude",
                "speedKmph",
                "heading",
                "accuracyMeters",
                "altitudeMeters",
                "recordedAt",
                "receivedAt",
                "source",
                "tracking"
            ]
        },

        "gps:trip-location": {
            audience: "Driver owning the active trip",
            roles: ["driver"],
            fields: [
                "gpsLocationId",
                "tripId",
                "vehicleId",
                "latitude",
                "longitude",
                "speedKmph",
                "heading",
                "accuracyMeters",
                "recordedAt",
                "tracking"
            ]
        },

        "gps:delivery-location": {
            audience: "Customer owning the eligible delivery",
            roles: ["customer"],
            fields: [
                "deliveryId",
                "trackingNumber",
                "deliveryStatus",
                "gpsLocationId",
                "latitude",
                "longitude",
                "recordedAt",
                "tracking"
            ]
        },

        "route:eta-updated": {
            audience: "Authorized company management",
            roles: managementRoles,
            fields: [
                "companyId",
                "tripId",
                "tripNumber",
                "driverId",
                "vehicleId",
                "gpsLocationId",
                "routeVersion",
                "eta",
                "recordedAt",
                "emittedAt"
            ]
        },

        "geofence:entered": {
            audience: "Authorized company management",
            roles: managementRoles,
            fields: routeEventFields
        },

        "geofence:exited": {
            audience: "Authorized company management",
            roles: managementRoles,
            fields: routeEventFields
        },

        "route:deviation": {
            audience: "Authorized company management",
            roles: managementRoles,
            fields: routeEventFields
        },

        "route:recovered": {
            audience: "Authorized company management",
            roles: managementRoles,
            fields: routeEventFields
        },

        "notification:new": {
            audience: "Authorized notification recipient",
            fields: [
                "notificationId",
                "notification",
                "unreadCount",
                "emittedAt"
            ]
        },

        "notification:read": {
            audience: "Authorized notification recipient",
            fields: [
                "notificationId",
                "isRead",
                "readAt",
                "unreadCount",
                "emittedAt"
            ]
        },

        "notification:unread-count": {
            audience: "Authorized notification recipient",
            fields: [
                "notificationId",
                "unreadCount",
                "reason",
                "emittedAt"
            ]
        }
    }
}