
const mongoose = require("mongoose")

const driverSchema = new mongoose.Schema({

    userId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: "User",
        required: true,
        unique: true
    },

    companyId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: "Company",
        required: true
    },

    licenseNumber: {
        type: String,
        required: true,
        trim: true,
        uppercase: true
    },

    licenseExpiry: {
        type: Date,
        required: true
    },

    licenseCategories: {
        type: [{
            type: String,
            trim: true,
            uppercase: true
        }],
        required: true,
        validate: {
            validator: function (categories) {
                return categories.length > 0 &&
                    categories.every(category =>
                        category.length > 0
                    )
            },
            message: "At least one license category is required"
        }
    },

    joiningDate: {
        type: Date,
        required: true
    },

    availabilityStatus: {
        type: String,
        enum: [
            "available",
            "assigned",
            "on_trip",
            "off_duty",
            "unavailable"
        ],
        default: "off_duty"
    }

}, {
    timestamps: true
})


// Prevent duplicate licenses within a company

driverSchema.index(
    {
        companyId: 1,
        licenseNumber: 1
    },
    {
        unique: true
    }
)


// Optimize company driver availability queries

driverSchema.index({
    companyId: 1,
    availabilityStatus: 1
})


// Optimize license expiry queries

driverSchema.index({
    companyId: 1,
    licenseExpiry: 1
})


module.exports = mongoose.model("Driver", driverSchema)
