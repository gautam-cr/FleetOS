
const mongoose = require("mongoose")


// ==================== CONSTANTS ====================

const deliveryStatuses = [
    "created",
    "assigned",
    "in_transit",
    "arrived",
    "delivered",
    "cancelled",
    "failed"
]

const deliveryPriorities = [
    "low",
    "normal",
    "high",
    "urgent"
]


// ==================== LOCATION SCHEMA ====================

const locationSchema = new mongoose.Schema({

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
            validator: function (coordinates) {

                return Array.isArray(coordinates) &&
                    coordinates.length === 2 &&
                    coordinates.every(Number.isFinite) &&
                    coordinates[0] >= -180 &&
                    coordinates[0] <= 180 &&
                    coordinates[1] >= -90 &&
                    coordinates[1] <= 90
            },

            message: "Invalid longitude or latitude"
        }
    }

}, {
    _id: false
})


// ==================== ADDRESS SCHEMA ====================

const addressSchema = new mongoose.Schema({

    contactName: {
        type: String,
        required: true,
        trim: true,
        maxlength: 100
    },

    contactPhone: {
        type: String,
        required: true,
        trim: true,
        maxlength: 20
    },

    addressLine: {
        type: String,
        required: true,
        trim: true,
        maxlength: 500
    },

    city: {
        type: String,
        required: true,
        trim: true,
        maxlength: 100
    },

    state: {
        type: String,
        required: true,
        trim: true,
        default: "Kerala",
        maxlength: 100
    },

    postalCode: {
        type: String,
        required: true,
        trim: true,
        match: /^[1-9]\d{5}$/
    },

    country: {
        type: String,
        enum: ["India"],
        default: "India"
    },

    location: {
        type: locationSchema,
        default: undefined
    }

}, {
    _id: false
})


// ==================== PACKAGE SCHEMA ====================

const packageSchema = new mongoose.Schema({

    description: {
        type: String,
        required: true,
        trim: true,
        maxlength: 500
    },

    weightKg: {
        type: Number,
        required: true,

        validate: {
            validator: function (value) {
                return Number.isFinite(value) && value > 0
            },

            message: "Package weight must be greater than zero"
        }
    },

    quantity: {
        type: Number,
        required: true,
        min: 1,

        validate: {
            validator: Number.isSafeInteger,
            message: "Quantity must be a positive integer"
        }
    },

    isFragile: {
        type: Boolean,
        default: false
    }

}, {
    _id: false
})


// ==================== STATUS HISTORY SCHEMA ====================

const statusHistorySchema = new mongoose.Schema({

    status: {
        type: String,
        enum: deliveryStatuses,
        required: true
    },

    changedBy: {
        type: mongoose.Schema.Types.ObjectId,
        ref: "User",
        default: null
    },

    changedAt: {
        type: Date,
        default: Date.now,
        required: true
    },

    remarks: {
        type: String,
        trim: true,
        maxlength: 500,
        default: ""
    }

}, {
    _id: false
})


// ==================== DELIVERY SCHEMA ====================

const deliverySchema = new mongoose.Schema({

    companyId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: "Company",
        required: true,
        immutable: true
    },

    trackingNumber: {
        type: String,
        required: true,
        unique: true,
        immutable: true,
        uppercase: true,
        trim: true,
        maxlength: 50
    },

    customerId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: "User",
        required: true
    },


    // ==================== ADDRESSES ====================

    pickupAddress: {
        type: addressSchema,
        required: true
    },

    deliveryAddress: {
        type: addressSchema,
        required: true
    },


    // ==================== PACKAGE DETAILS ====================

    packageDetails: {
        type: packageSchema,
        required: true
    },


    // ==================== SCHEDULING ====================

    scheduledPickupAt: {
        type: Date,
        required: true
    },

    expectedDeliveryAt: {
        type: Date,
        required: true,

        validate: {
            validator: function (value) {

                // Query validation:
                // Both dates must be supplied together.

                if (this instanceof mongoose.Query) {

                    const pickupDate = this.get(
                        "scheduledPickupAt"
                    )

                    return Boolean(pickupDate) &&
                        value > new Date(pickupDate)
                }

                // Normal document validation.

                return Boolean(this.scheduledPickupAt) &&
                    value > this.scheduledPickupAt
            },

            message:
                "Expected delivery must be after scheduled pickup"
        }
    },


    // ==================== RESOURCE ASSIGNMENT ====================

    assignedDriver: {
        type: mongoose.Schema.Types.ObjectId,
        ref: "Driver",
        default: null
    },

    assignedVehicle: {
        type: mongoose.Schema.Types.ObjectId,
        ref: "Vehicle",
        default: null
    },


    // ==================== DELIVERY STATUS ====================

    status: {
        type: String,
        enum: deliveryStatuses,
        default: "created",
        required: true
    },

    priority: {
        type: String,
        enum: deliveryPriorities,
        default: "normal"
    },

    specialInstructions: {
        type: String,
        trim: true,
        maxlength: 1000,
        default: ""
    },


    // ==================== ACTUAL TIMESTAMPS ====================

    pickedUpAt: {
        type: Date,
        default: null
    },

    arrivedAt: {
        type: Date,
        default: null
    },

    deliveredAt: {
        type: Date,
        default: null
    },

    cancelledAt: {
        type: Date,
        default: null
    },

    failedAt: {
        type: Date,
        default: null
    },


    // ==================== EXCEPTION DETAILS ====================

    cancellationReason: {
        type: String,
        trim: true,
        maxlength: 500,
        default: ""
    },

    failureReason: {
        type: String,
        trim: true,
        maxlength: 500,
        default: ""
    },


    // ==================== STATUS HISTORY ====================

    statusHistory: {
        type: [statusHistorySchema],
        default: []
    },


    // ==================== AUDIT INFORMATION ====================

    createdBy: {
        type: mongoose.Schema.Types.ObjectId,
        ref: "User",
        required: true,
        immutable: true
    }

}, {
    timestamps: true
})


// ==================== DATABASE INDEXES ====================

deliverySchema.index({
    companyId: 1,
    createdAt: -1,
    _id: -1
})

deliverySchema.index({
    companyId: 1,
    status: 1,
    createdAt: -1
})

deliverySchema.index({
    companyId: 1,
    customerId: 1,
    createdAt: -1
})

deliverySchema.index({
    companyId: 1,
    assignedDriver: 1,
    status: 1
})

deliverySchema.index({
    companyId: 1,
    assignedVehicle: 1,
    status: 1
})

deliverySchema.index({
    companyId: 1,
    status: 1,
    scheduledPickupAt: 1
})

deliverySchema.index({
    companyId: 1,
    priority: 1,
    createdAt: -1
})


// ==================== EXPORT ====================

module.exports = mongoose.model(
    "Delivery",
    deliverySchema
)
