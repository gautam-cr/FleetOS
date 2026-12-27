
const mongoose = require("mongoose")

const pointSchema = new mongoose.Schema({

    type: {
        type: String,
        enum: ["Point"],
        default: "Point",
        required: true
    },

    coordinates: {
        type: [Number],
        required: true,
        default: undefined,

        validate: {
            validator: coordinates => {

                if (
                    !Array.isArray(coordinates) ||
                    coordinates.length !== 2
                ) {
                    return false
                }

                const [longitude, latitude] = coordinates

                return (
                    Number.isFinite(longitude) &&
                    Number.isFinite(latitude) &&
                    longitude >= -180 &&
                    longitude <= 180 &&
                    latitude >= -90 &&
                    latitude <= 90
                )
            },

            message: "Invalid GPS coordinates"
        }
    }

}, { _id: false })


const gpsLocationSchema = new mongoose.Schema({

    companyId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: "Company",
        required: true,
        immutable: true
    },

    driverId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: "Driver",
        required: true,
        immutable: true
    },

    vehicleId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: "Vehicle",
        required: true,
        immutable: true
    },

    tripId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: "Trip",
        required: true,
        immutable: true
    },

    location: {
        type: pointSchema,
        required: true
    },

    speedKmph: {
        type: Number,
        default: null,
        min: 0,
        max: 300,
        validate: value =>
            value === null || Number.isFinite(value)
    },

    heading: {
        type: Number,
        default: null,

        validate: value =>
            value === null ||
            (
                Number.isFinite(value) &&
                value >= 0 &&
                value < 360
            )
    },

    accuracyMeters: {
        type: Number,
        default: null,
        min: 0,
        validate: value =>
            value === null || Number.isFinite(value)
    },

    altitudeMeters: {
        type: Number,
        default: null,
        validate: value =>
            value === null || Number.isFinite(value)
    },

    recordedAt: {
        type: Date,
        required: true,
        immutable: true
    },

    receivedAt: {
        type: Date,
        default: Date.now,
        required: true,
        immutable: true
    },

    source: {
        type: String,
        enum: ["mobile", "gps_device", "manual"],
        default: "mobile",
        required: true
    }

}, {
    timestamps: {
        createdAt: true,
        updatedAt: false
    },

    versionKey: false
})


// Vehicle location history

gpsLocationSchema.index({
    companyId: 1,
    vehicleId: 1,
    recordedAt: -1,
    _id: -1
}, {
    name: "gps_vehicle_history"
})


// Trip location history

gpsLocationSchema.index({
    companyId: 1,
    tripId: 1,
    recordedAt: -1,
    _id: -1
}, {
    name: "gps_trip_history"
})


// Driver location history

gpsLocationSchema.index({
    companyId: 1,
    driverId: 1,
    recordedAt: -1,
    _id: -1
}, {
    name: "gps_driver_history"
})


// Geospatial queries

gpsLocationSchema.index({
    companyId: 1,
    location: "2dsphere"
}, {
    name: "gps_company_geospatial"
})


// Duplicate location protection

gpsLocationSchema.index({
    companyId: 1,
    tripId: 1,
    recordedAt: 1
}, {
    unique: true,
    name: "unique_gps_trip_timestamp"
})


module.exports = mongoose.model(
    "GPSLocation",
    gpsLocationSchema,
    "gpslocations"
)
