const mongoose = require("mongoose")

const notificationSchema = new mongoose.Schema({

    companyId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: "Company",
        required: true
    },

    recipientId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: "User",
        required: true
    },

    type: {
        type: String,
        enum: [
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
            "vehicle_maintenance_due",

            "system"
        ],
        required: true
    },

    title: {
        type: String,
        required: true,
        trim: true,
        maxlength: 150
    },

    message: {
        type: String,
        required: true,
        trim: true,
        maxlength: 1000
    },

    priority: {
        type: String,
        enum: [
            "low",
            "normal",
            "high",
            "critical"
        ],
        default: "normal"
    },

    resourceType: {
        type: String,
        enum: [
            "trip",
            "delivery",
            "driver",
            "vehicle",
            "company",
            "user",
            "alert"
        ],
        required: true
    },

    resourceId: {
        type: mongoose.Schema.Types.ObjectId,
        required: true
    },

    alertId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: "Alert",
        default: null
    },

    eventKey: {
        type: String,
        required: true,
        trim: true,
        maxlength: 300
    },

    metadata: {
        type: mongoose.Schema.Types.Mixed,
        default: () => ({})
    },

    readAt: {
        type: Date,
        default: null
    }

}, {
    timestamps: true
})


// ==================== PREVENT DUPLICATE NOTIFICATIONS ====================

notificationSchema.index({

    companyId: 1,
    recipientId: 1,
    eventKey: 1

}, {

    unique: true,

    name: "unique_recipient_notification"

})


// ==================== USER NOTIFICATION HISTORY ====================

notificationSchema.index({

    companyId: 1,
    recipientId: 1,
    createdAt: -1,
    _id: -1

})


// ==================== UNREAD NOTIFICATIONS ====================

notificationSchema.index({

    companyId: 1,
    recipientId: 1,
    readAt: 1,
    createdAt: -1,
    _id: -1

})


module.exports = mongoose.model(

    "Notification",

    notificationSchema

)