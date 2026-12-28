const mongoose = require("mongoose")

const {

    stripSensitiveDocumentFields

} = require("../utils/sensitiveDataUtils")


const userModel = new mongoose.Schema({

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

    password: {

        type: String,

        required: true,

        select: false
    },

    phone: {

        type: String,

        required: true
    },

    role: {

        type: String,

        enum: [

            "super_admin",

            "company_admin",

            "dispatcher",

            "driver",

            "customer"
        ],

        default: "customer"
    },

    companyId: {

        type: mongoose.Schema.Types.ObjectId,

        ref: "Company",

        required: function () {

            return this.role !== "super_admin"
        }
    },

    isActive: {

        type: Boolean,

        default: true
    }

}, {

    timestamp: true,

    toJSON: {

        transform:
            stripSensitiveDocumentFields
    },

    toObject: {

        transform:
            stripSensitiveDocumentFields
    }
})


module.exports = mongoose.model(
    "User",
    userModel
)