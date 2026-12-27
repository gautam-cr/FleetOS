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
    }

}, {
    timestamps: true
})


// Prevent duplicate transition events

routeEventSchema.index(
    {
        companyId: 1,
        tripId: 1,
        eventKey: 1
    },
    {
        unique: true,
        name: "unique_route_event"
    }
)


// Trip event history

routeEventSchema.index({
    companyId: 1,
    tripId: 1,
    recordedAt: -1
})


// Company event filtering

routeEventSchema.index({
    companyId: 1,
    eventType: 1,
    recordedAt: -1
})


module.exports = mongoose.model(
    "RouteEvent",
    routeEventSchema
)