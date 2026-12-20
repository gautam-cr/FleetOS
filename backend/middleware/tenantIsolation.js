const createError = require("../utils/createError")

const tenantIsolation = (req, res, next) => {

    if (!req.user) {
        return next(createError("Please login", 401))
    }

    if (!req.user.companyId) {
        return next(createError("Company access required", 403))
    }

    req.companyId = req.user.companyId

    next()
}

module.exports = tenantIsolation