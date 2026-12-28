const MANAGEMENT_ROLES = [
    "company_admin",
    "dispatcher"
]

const notificationPolicy = {

    trip_assigned: {
        resourceType: "trip",
        audience: "driver",
        title: "Trip assigned",
        message: "A trip has been assigned to a driver.",
        priority: "normal"
    },

    trip_started: {
        resourceType: "trip",
        audience: "driver",
        title: "Trip started",
        message: "The assigned trip is now in progress.",
        priority: "normal"
    },

    trip_completed: {
        resourceType: "trip",
        audience: "driver",
        title: "Trip completed",
        message: "The trip has been completed successfully.",
        priority: "normal"
    },

    trip_cancelled: {
        resourceType: "trip",
        audience: "driver",
        title: "Trip cancelled",
        message: "The assigned trip has been cancelled.",
        priority: "high"
    },

    trip_failed: {
        resourceType: "trip",
        audience: "driver",
        title: "Trip failed",
        message: "The trip could not be completed.",
        priority: "high"
    },

    delivery_assigned: {
        resourceType: "delivery",
        audience: "customer",
        title: "Delivery assigned",
        message: "The delivery has been assigned for dispatch.",
        priority: "normal"
    },

    delivery_picked_up: {
        resourceType: "delivery",
        audience: "customer",
        title: "Delivery picked up",
        message: "The shipment has been picked up.",
        priority: "normal"
    },

    delivery_completed: {
        resourceType: "delivery",
        audience: "customer",
        title: "Delivery completed",
        message: "The shipment has been delivered successfully.",
        priority: "normal"
    },

    delivery_failed: {
        resourceType: "delivery",
        audience: "customer",
        title: "Delivery failed",
        message: "The shipment could not be delivered.",
        priority: "high"
    },

    delivery_delayed: {
        resourceType: "delivery",
        audience: "customer",
        title: "Delivery delayed",
        message: "The shipment is experiencing a delay.",
        priority: "high"
    },

    route_deviation: {
        resourceType: "trip",
        audience: "management",
        title: "Route deviation detected",
        message: "A vehicle has deviated from its planned route.",
        priority: "high"
    },

    route_recovered: {
        resourceType: "trip",
        audience: "management",
        title: "Route recovered",
        message: "The vehicle has returned to its planned route.",
        priority: "normal"
    },

    geofence_entered: {
        resourceType: "trip",
        audience: "management",
        title: "Geofence entered",
        message: "A vehicle has entered an operational geofence.",
        priority: "normal"
    },

    geofence_exited: {
        resourceType: "trip",
        audience: "management",
        title: "Geofence exited",
        message: "A vehicle has exited an operational geofence.",
        priority: "normal"
    },

    gps_stale: {
        resourceType: "trip",
        audience: "management",
        title: "GPS signal unavailable",
        message: "Fresh vehicle location updates are unavailable.",
        priority: "high"
    },

    gps_recovered: {
        resourceType: "trip",
        audience: "management",
        title: "GPS tracking recovered",
        message: "Fresh vehicle location updates have resumed.",
        priority: "normal"
    },

    license_expiring: {
        resourceType: "driver",
        audience: "driver",
        title: "Driving license expiring",
        message: "The driving license is approaching its expiry date.",
        priority: "high"
    },

    license_expired: {
        resourceType: "driver",
        audience: "driver",
        title: "Driving license expired",
        message: "The driving license has expired.",
        priority: "critical"
    },

    vehicle_document_expiring: {
        resourceType: "vehicle",
        audience: "management",
        title: "Vehicle document expiring",
        message: "A vehicle document is approaching its expiry date.",
        priority: "high"
    },

    vehicle_document_expired: {
        resourceType: "vehicle",
        audience: "management",
        title: "Vehicle document expired",
        message: "A required vehicle document has expired.",
        priority: "critical"
    },

    vehicle_maintenance_due: {
        resourceType: "vehicle",
        audience: "management",
        title: "Vehicle maintenance due",
        message: "A vehicle requires scheduled maintenance.",
        priority: "high"
    }

}


const getNotificationPolicy = type => {

    if (
        typeof type !== "string" ||
        !Object.hasOwn(notificationPolicy, type)
    ) {
        return null
    }

    return notificationPolicy[type]
}


module.exports = {

    MANAGEMENT_ROLES,

    getNotificationPolicy

}