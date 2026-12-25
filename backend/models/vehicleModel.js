
const mongoose = require("mongoose")


const vehicleDocumentSchema = new mongoose.Schema({

    documentNumber: {
        type: String,
        trim: true,
        maxlength: 100
    },

    expiryDate: {
        type: Date
    }

}, {
    _id: false
})


const vehicleSchema = new mongoose.Schema({

    // ==================== COMPANY ====================

    companyId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: "Company",
        required: true
    },


    // ==================== VEHICLE IDENTITY ====================

    registrationNumber: {
        type: String,
        required: true,
        trim: true,
        uppercase: true,
        maxlength: 20,
        set: value => typeof value === "string"
            ? value.replace(/[\s-]/g, "").toUpperCase()
            : value
    },

    vehicleType: {
        type: String,
        required: true,
        enum: [
            "two_wheeler",
            "three_wheeler",
            "car",
            "van",
            "pickup",
            "mini_truck",
            "truck",
            "heavy_truck"
        ]
    },

    manufacturer: {
        type: String,
        required: true,
        trim: true,
        maxlength: 100
    },

    model: {
        type: String,
        required: true,
        trim: true,
        maxlength: 100
    },

    manufacturingYear: {
        type: Number,
        required: true,
        min: 1900,
        validate: {
            validator: function (value) {
                return Number.isInteger(value) &&
                    value <= new Date().getFullYear()
            },
            message: "Invalid manufacturing year"
        }
    },


    // ==================== VEHICLE SPECIFICATIONS ====================

    fuelType: {
        type: String,
        required: true,
        enum: [
            "petrol",
            "diesel",
            "cng",
            "electric",
            "hybrid",
            "lpg"
        ]
    },

    chassisNumber: {
        type: String,
        trim: true,
        uppercase: true,
        maxlength: 50
    },

    engineNumber: {
        type: String,
        trim: true,
        uppercase: true,
        maxlength: 50
    },

    loadCapacityKg: {
        type: Number,
        required: true,
        min: 0
    },

    odometerKm: {
        type: Number,
        min: 0,
        default: 0
    },


    // ==================== VEHICLE DOCUMENTS ====================

    documents: {

        insurance: {
            type: vehicleDocumentSchema,
            default: undefined
        },

        fitnessCertificate: {
            type: vehicleDocumentSchema,
            default: undefined
        },

        permit: {
            type: vehicleDocumentSchema,
            default: undefined
        },

        pollutionCertificate: {
            type: vehicleDocumentSchema,
            default: undefined
        },

        registrationCertificate: {
            type: vehicleDocumentSchema,
            default: undefined
        }
    },


    // ==================== DRIVER ASSIGNMENT ====================

    assignedDriver: {
        type: mongoose.Schema.Types.ObjectId,
        ref: "Driver",
        default: null
    },


    // ==================== VEHICLE STATUS ====================

    availabilityStatus: {
        type: String,
        enum: [
            "available",
            "assigned",
            "on_trip",
            "maintenance",
            "unavailable"
        ],
        default: "unavailable"
    },

    isActive: {
        type: Boolean,
        default: true
    }

}, {
    timestamps: true
})


// ==================== DATABASE INDEXES ====================

// Prevent duplicate vehicle registration within a company.

vehicleSchema.index(
    {
        companyId: 1,
        registrationNumber: 1
    },
    {
        unique: true
    }
)


// Optimize vehicle availability queries.

vehicleSchema.index({
    companyId: 1,
    availabilityStatus: 1
})


// Optimize active vehicle queries.

vehicleSchema.index({
    companyId: 1,
    isActive: 1
})


// Optimize vehicle type filtering.

vehicleSchema.index({
    companyId: 1,
    vehicleType: 1
})


// Prevent one driver being assigned to multiple vehicles
// within the same company.

vehicleSchema.index(
    {
        companyId: 1,
        assignedDriver: 1
    },
    {
        unique: true,
        partialFilterExpression: {
            assignedDriver: {
                $type: "objectId"
            }
        }
    }
)


// ==================== EXPORT ====================

module.exports = mongoose.model(
    "Vehicle",
    vehicleSchema
)
