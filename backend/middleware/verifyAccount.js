const User = require("../models/userModel")
const Company = require("../models/companyModel")
const createError = require("../utils/createError")

const verifyAccount = async (req, res, next) => {

    if (!req.user) {
        return next(createError("Please login", 401))
    }

    const user = await User.findById(req.user.userId)
    

    if (!user) {
        return next(createError("User not found", 401))
    }

    if (!user.isActive) {
        return next(createError("Account is deactivated", 403))
    }

    if (user.role !== "super_admin") {

        const company = await Company.findById(user.companyId)

        if (!company || !company.isActive) {
            return next(createError("Company is inactive", 403))
        }
    }

    req.user = {
        userId: user._id,
        role: user.role,
        companyId: user.companyId
    }

    next()
}

module.exports = verifyAccount