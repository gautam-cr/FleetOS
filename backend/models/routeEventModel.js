const mongoose = require("mongoose")

const routeEventSchema = new mongoose.Schema({

    companyId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: "Company",
        required: true
    },

    tripId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: "Trip",
        required: true
    },

    driverId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: "Driver",
        required: true
    },

    vehicleId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: "Vehicle",
        required: true
    },

    gpsLocationId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: "GPSLocation",
        required: true
    },

    routeVersion: {
        type: Number,
        required: true,
        min: 1
    },

    eventType: {
        type: String,
        enum: [
            "geofence_entered",
            "geofence_exited",
            "route_deviation",
            "route_recovered"
        ],
        required: true
    },

    eventKey: {
        type: String,
        required: true
    },

    payload: {
        type: mongoose.Schema.Types.Mixed,
        required: true
    },

    recordedAt: {
        type: Date,
        required: true
    },

    // Phase 12.6 processing fields.

    operationalProcessedAt: {
        type: Date,
        default: null
    },

    operationalOutcome: {
        type: String,
        enum: [
            "alert_opened",
            "alert_refreshed",
            "alert_resolved",
            "notification_created",
            "no_open_alert",
            "ignored_inactive_company",
            "ignored_inactive_trip",
            "ignored_route_version",
            "ignored_out_of_order"
        ],
        default: null
    },

    operationalAlertId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: "Alert",
        default: null
    }

}, {

    timestamps: true

})


// ==================== EXISTING INDEXES ====================

routeEventSchema.index({

    companyId: 1,

    tripId: 1,

    eventKey: 1

}, {

    unique: true,

    name: "unique_route_event"

})


routeEventSchema.index({

    companyId: 1,

    tripId: 1,

    recordedAt: -1

})


routeEventSchema.index({

    companyId: 1,

    eventType: 1,

    recordedAt: -1

})


// ==================== NEW PROCESSING INDEX ====================

routeEventSchema.index({

    operationalProcessedAt: 1,

    createdAt: 1,

    _id: 1

}, {

    name: "pending_operational_events"

})


module.exports = mongoose.model(

    "RouteEvent",

    routeEventSchema

)