
const mongoose = require("mongoose")


// ==================== TRIP STATUSES ====================

const tripStatuses = [
    "assigned",
    "in_progress",
    "completed",
    "cancelled",
    "failed"
]


// ==================== STATUS HISTORY SCHEMA ====================

const statusHistorySchema = new mongoose.Schema({

    status: {

        type: String,

        enum: tripStatuses,

        required: true
    },

    changedBy: {

        type: mongoose.Schema.Types.ObjectId,

        ref: "User",

        required: true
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


// ==================== TRIP SCHEMA ====================

const tripSchema = new mongoose.Schema({


    // ==================== COMPANY ====================

    companyId: {

        type: mongoose.Schema.Types.ObjectId,

        ref: "Company",

        required: true,

        immutable: true
    },


    // ==================== TRIP NUMBER ====================

    tripNumber: {

        type: String,

        required: true,

        unique: true,

        immutable: true,

        uppercase: true,

        trim: true,

        maxlength: 50,

        match: /^TRP-\d{8}-[A-F0-9]{16}$/
    },


    // ==================== ASSIGNED DRIVER ====================

    driverId: {

        type: mongoose.Schema.Types.ObjectId,

        ref: "Driver",

        required: true
    },


    // ==================== ASSIGNED VEHICLE ====================

    vehicleId: {

        type: mongoose.Schema.Types.ObjectId,

        ref: "Vehicle",

        required: true
    },


    // ==================== DELIVERY REFERENCES ====================

    deliveryIds: {

        type: [{
            type: mongoose.Schema.Types.ObjectId,
            ref: "Delivery",
            required: true
        }],

        required: true,

        default: undefined,

        validate: {

            validator: function (deliveries) {

                if (
                    !Array.isArray(deliveries) ||
                    deliveries.length === 0 ||
                    deliveries.length > 50
                ) {

                    return false
                }

                if (
                    !deliveries.every(
                        id => mongoose.isObjectIdOrHexString(id)
                    )
                ) {

                    return false
                }

                const uniqueDeliveries = new Set(
                    deliveries.map(id => id.toString())
                )

                return uniqueDeliveries.size ===
                    deliveries.length
            },

            message:
                "A trip must contain between 1 and 50 unique deliveries"
        }
    },


    // ==================== TOTAL SHIPMENT WEIGHT ====================

    totalWeightKg: {

        type: Number,

        required: true,

        validate: {

            validator: function (value) {

                return Number.isFinite(value) &&
                    value > 0
            },

            message:
                "Total shipment weight must be greater than zero"
        }
    },


    // ==================== VEHICLE CAPACITY SNAPSHOT ====================

    vehicleCapacityKg: {

        type: Number,

        required: true,

        validate: {

            validator: function (value) {

                return Number.isFinite(value) &&
                    value > 0
            },

            message:
                "Vehicle capacity must be greater than zero"
        }
    },


    // ==================== TRIP SCHEDULE ====================

    scheduledStartAt: {

        type: Date,

        required: true
    },

    expectedEndAt: {

        type: Date,

        required: true
    },


    // ==================== TRIP STATUS ====================

    status: {

        type: String,

        enum: tripStatuses,

        default: "assigned",

        required: true
    },


    // ==================== ACTIVE RESERVATION ====================

    isActive: {

        type: Boolean,

        default: true,

        required: true
    },


    // ==================== ACTUAL TIMESTAMPS ====================

    startedAt: {

        type: Date,

        default: null
    },

    completedAt: {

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


    // ==================== ODOMETER READINGS ====================

    startOdometerKm: {

        type: Number,

        min: 0,

        default: null,

        validate: {

            validator: value =>

                value === null ||
                Number.isFinite(value),

            message: "Invalid starting odometer"
        }
    },

    endOdometerKm: {

        type: Number,

        min: 0,

        default: null,

        validate: {

            validator: value =>

                value === null ||
                Number.isFinite(value),

            message: "Invalid ending odometer"
        }
    },


    // ==================== CANCELLATION AND FAILURE ====================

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


    // ==================== DISPATCH NOTES ====================

    notes: {

        type: String,

        trim: true,

        maxlength: 1000,

        default: ""
    },


    // ==================== STATUS HISTORY ====================

    statusHistory: {

        type: [statusHistorySchema],

        default: []
    },


    // ==================== CREATED BY ====================

    createdBy: {

        type: mongoose.Schema.Types.ObjectId,

        ref: "User",

        required: true,

        immutable: true
    }

}, {

    timestamps: true,

    optimisticConcurrency: true
})


// ==================== DOCUMENT VALIDATION ====================

tripSchema.pre("validate", function () {


    // Validate vehicle load capacity.

    if (
        Number.isFinite(this.totalWeightKg) &&
        Number.isFinite(this.vehicleCapacityKg) &&
        this.totalWeightKg > this.vehicleCapacityKg
    ) {

        this.invalidate(

            "totalWeightKg",

            "Total shipment weight exceeds vehicle capacity"
        )
    }


    // Validate trip schedule.

    if (
        this.scheduledStartAt &&
        this.expectedEndAt &&
        this.expectedEndAt <= this.scheduledStartAt
    ) {

        this.invalidate(

            "expectedEndAt",

            "Expected end must be after scheduled start"
        )
    }


    // Ensure active reservation matches trip status.

    const shouldBeActive = [

        "assigned",

        "in_progress"

    ].includes(this.status)

    if (this.isActive !== shouldBeActive) {

        this.invalidate(

            "isActive",

            "Active reservation does not match trip status"
        )
    }


    // Validate odometer readings.

    if (
        this.endOdometerKm !== null &&
        this.startOdometerKm === null
    ) {

        this.invalidate(

            "endOdometerKm",

            "Starting odometer is required"
        )
    }

    if (
        this.startOdometerKm !== null &&
        this.endOdometerKm !== null &&
        this.endOdometerKm < this.startOdometerKm
    ) {

        this.invalidate(

            "endOdometerKm",

            "Ending odometer cannot be below starting odometer"
        )
    }


    // Started trips require a starting timestamp.

    if (
        ["in_progress", "completed", "failed"]
            .includes(this.status) &&
        !this.startedAt
    ) {

        this.invalidate(

            "startedAt",

            "Trip starting timestamp is required"
        )
    }


    // Completed trips require a completion timestamp.

    if (
        this.status === "completed" &&
        !this.completedAt
    ) {

        this.invalidate(

            "completedAt",

            "Trip completion timestamp is required"
        )
    }


    // Cancelled trips require a timestamp and reason.

    if (this.status === "cancelled") {

        if (!this.cancelledAt) {

            this.invalidate(

                "cancelledAt",

                "Trip cancellation timestamp is required"
            )
        }

        if (!this.cancellationReason) {

            this.invalidate(

                "cancellationReason",

                "Cancellation reason is required"
            )
        }
    }


    // Failed trips require a timestamp and reason.

    if (this.status === "failed") {

        if (!this.failedAt) {

            this.invalidate(

                "failedAt",

                "Trip failure timestamp is required"
            )
        }

        if (!this.failureReason) {

            this.invalidate(

                "failureReason",

                "Failure reason is required"
            )
        }
    }


    // Validate terminal timestamp chronology.

    if (
        this.startedAt &&
        this.completedAt &&
        this.completedAt < this.startedAt
    ) {

        this.invalidate(

            "completedAt",

            "Completion cannot be before trip start"
        )
    }

    if (
        this.startedAt &&
        this.failedAt &&
        this.failedAt < this.startedAt
    ) {

        this.invalidate(

            "failedAt",

            "Failure cannot be before trip start"
        )
    }
})


// ==================== DATABASE INDEXES ====================


// Company trip listing.

tripSchema.index({

    companyId: 1,

    createdAt: -1,

    _id: -1
})


// Filter trips by status.

tripSchema.index({

    companyId: 1,

    status: 1,

    createdAt: -1
})


// Driver trip history.

tripSchema.index({

    companyId: 1,

    driverId: 1,

    createdAt: -1
})


// Vehicle trip history.

tripSchema.index({

    companyId: 1,

    vehicleId: 1,

    createdAt: -1
})


// Delivery trip history.

tripSchema.index({

    companyId: 1,

    deliveryIds: 1,

    createdAt: -1
})


// Scheduled trip filtering.

tripSchema.index({

    companyId: 1,

    scheduledStartAt: 1
})


// ==================== ACTIVE DRIVER RESERVATION ====================

tripSchema.index(

    {
        companyId: 1,
        driverId: 1
    },

    {
        name: "unique_active_driver_trip",

        unique: true,

        partialFilterExpression: {
            isActive: true
        }
    }
)


// ==================== ACTIVE VEHICLE RESERVATION ====================

tripSchema.index(

    {
        companyId: 1,
        vehicleId: 1
    },

    {
        name: "unique_active_vehicle_trip",

        unique: true,

        partialFilterExpression: {
            isActive: true
        }
    }
)


// ==================== ACTIVE DELIVERY RESERVATION ====================

tripSchema.index(

    {
        companyId: 1,
        deliveryIds: 1
    },

    {
        name: "unique_active_delivery_trip",

        unique: true,

        partialFilterExpression: {
            isActive: true
        }
    }
)


// ==================== EXPORT MODEL ====================

module.exports = mongoose.model(
    "Trip",
    tripSchema
)
