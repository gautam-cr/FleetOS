const mongoose = require("mongoose")


const companyModel = new mongoose.Schema({

    name: {
        type: String,
        required: true,
        trim: true
    },

    email: {
        type: String,
        required: true,
        unique: true,
        lowercase: true,
        trim: true
    },

    phone: {
        type: String,
        required: true
    },

    address: {
        type: String,
        required: true
    },

    city: {
        type: String,
        required: true
    },

    state: {
        type: String,
        default: "Kerala"
    },

    gstNumber: {
        type: String,
        trim: true
    },

    isActive: {
        type: Boolean,
        default: true
    }

}, {

    timestamps: true
})


module.exports = mongoose.model(
    "Company",
    companyModel
)