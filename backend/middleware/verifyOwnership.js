const mongoose = require("mongoose")
const createError = require("../utils/createError")

const verifyOwnership = (Model, ownerField) => {

    return async (req, res, next) => {

        if (!req.user) {
            return next(createError("Please login", 401))
        }

        if (!req.companyId) {
            return next(createError("Company access required", 403))
        }

        if (!mongoose.isObjectIdOrHexString(req.params.id)) {
            return next(createError("Invalid resource ID", 400))
        }

        const resource = await Model.findOne({
            $and: [
                { _id: req.params.id },
                { companyId: req.companyId },
                { [ownerField]: req.user.userId }
            ]
        })

        if (!resource) {
            return next(createError("Resource not found", 404))
        }

        req.resource = resource

        next()
    }
}

module.exports = verifyOwnership