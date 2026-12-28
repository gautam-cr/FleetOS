const mongoose = require("mongoose")

const {

    stripSensitiveDocumentFields

} = require("../utils/sensitiveDataUtils")


const refreshTokenSchema = new mongoose.Schema({

    userId: {

        type: mongoose.Schema.Types.ObjectId,

        ref: "User",

        required: true
    },

    token: {

        type: String,

        required: true,

        unique: true,

        select: false
    },

    expiresAt: {

        type: Date,

        required: true
    },

    isRevoked: {

        type: Boolean,

        default: false
    }

}, {

    timestamps: true,

    toJSON: {

        transform:
            stripSensitiveDocumentFields
    },

    toObject: {

        transform:
            stripSensitiveDocumentFields
    }
})


// ==================== AUTOMATIC EXPIRY ====================

refreshTokenSchema.index(

    { expiresAt: 1 },

    { expireAfterSeconds: 0 }
)


module.exports = mongoose.model(

    "RefreshToken",

    refreshTokenSchema
)