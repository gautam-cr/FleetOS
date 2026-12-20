const createError = require("../utils/createError")

const authorizeRoles = (...roles) => {

    return (req, res, next) => {

        if (!req.user) {
            return next(
                createError("Please login to access", 401)
            )
        }

        if (!roles.includes(req.user.role)) {
            return next(
                createError("Access denied", 403)
            )
        }

        next()
    }
}

module.exports = authorizeRoles