const mongoose = require("mongoose")

const alertSchema = new mongoose.Schema({

    companyId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: "Company",
        required: true
    },

    type: {
        type: String,
        enum: [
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

    severity: {
        type: String,
        enum: [
            "low",
            "medium",
            "high",
            "critical"
        ],
        default: "medium"
    },

    status: {
        type: String,
        enum: [
            "open",
            "acknowledged",
            "resolved"
        ],
        default: "open"
    },

    resourceType: {
        type: String,
        enum: [
            "trip",
            "delivery",
            "driver",
            "vehicle"
        ],
        required: true
    },

    resourceId: {
        type: mongoose.Schema.Types.ObjectId,
        required: true
    },

    deduplicationKey: {
        type: String,
        required: true,
        trim: true,
        maxlength: 300
    },

    sourceEventId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: "RouteEvent",
        default: null
    },

    metadata: {
        type: mongoose.Schema.Types.Mixed,
        default: () => ({})
    },

    triggerCount: {
        type: Number,
        default: 1,
        min: 1,
        validate: {
            validator: Number.isInteger,
            message: "Trigger count must be an integer"
        }
    },

    firstTriggeredAt: {
        type: Date,
        default: Date.now
    },

    lastTriggeredAt: {
        type: Date,
        default: Date.now
    },

    acknowledgedBy: {
        type: mongoose.Schema.Types.ObjectId,
        ref: "User",
        default: null
    },

    acknowledgedAt: {
        type: Date,
        default: null
    },

    resolvedBy: {
        type: mongoose.Schema.Types.ObjectId,
        ref: "User",
        default: null
    },

    resolvedAt: {
        type: Date,
        default: null
    },

    resolutionReason: {
        type: String,
        trim: true,
        default: "",
        maxlength: 500
    }

}, {
    timestamps: true
})


// ==================== LIFECYCLE VALIDATION ====================

alertSchema.pre("validate", function () {

    const hasAcknowledgmentUser = Boolean(
        this.acknowledgedBy
    )

    const hasAcknowledgmentTime = Boolean(
        this.acknowledgedAt
    )

    if (
        hasAcknowledgmentUser !==
        hasAcknowledgmentTime
    ) {

        this.invalidate(

            "acknowledgedAt",

            "Acknowledgment user and time must both be present"

        )
    }

    if (
        this.status === "open" &&
        (
            this.acknowledgedBy ||
            this.acknowledgedAt
        )
    ) {

        this.invalidate(

            "status",

            "Open alert cannot contain acknowledgment details"

        )
    }

    if (
        this.status === "acknowledged" &&
        (
            !this.acknowledgedBy ||
            !this.acknowledgedAt
        )
    ) {

        this.invalidate(

            "status",

            "Acknowledged alert requires acknowledgment details"

        )
    }

    if (
        this.status === "resolved" &&
        !this.resolvedAt
    ) {

        this.invalidate(

            "resolvedAt",

            "Resolved alert requires a resolution time"

        )
    }

    if (
        this.status !== "resolved" &&
        (
            this.resolvedAt ||
            this.resolvedBy ||
            this.resolutionReason
        )
    ) {

        this.invalidate(

            "status",

            "Unresolved alert cannot contain resolution details"

        )
    }

    if (
        this.firstTriggeredAt &&
        this.lastTriggeredAt &&
        this.lastTriggeredAt < this.firstTriggeredAt
    ) {

        this.invalidate(

            "lastTriggeredAt",

            "Last trigger cannot precede first trigger"

        )
    }

    if (
        this.acknowledgedAt &&
        this.resolvedAt &&
        this.resolvedAt < this.acknowledgedAt
    ) {

        this.invalidate(

            "resolvedAt",

            "Resolution cannot precede acknowledgment"

        )
    }
})


// ==================== PREVENT DUPLICATE ACTIVE ALERTS ====================

alertSchema.index({

    companyId: 1,
    deduplicationKey: 1

}, {

    unique: true,

    partialFilterExpression: {

        status: {
            $in: ["open", "acknowledged"]
        }

    },

    name: "unique_active_alert"

})


// ==================== COMPANY ALERT FILTERING ====================

alertSchema.index({

    companyId: 1,
    status: 1,
    createdAt: -1

})


// ==================== SEVERITY FILTERING ====================

alertSchema.index({

    companyId: 1,
    severity: 1,
    createdAt: -1

})


// ==================== RESOURCE ALERT HISTORY ====================

alertSchema.index({

    companyId: 1,
    resourceType: 1,
    resourceId: 1,
    createdAt: -1

})


module.exports = mongoose.model(

    "Alert",

    alertSchema

)