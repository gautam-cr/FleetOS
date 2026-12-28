const {

    verifyAccessToken

} = require("../utils/generateToken")

const createError = require("../utils/createError")

const validate = (req, res, next) => {

    const authorization = req.headers.authorization

    if (typeof authorization !== "string") {

        return next(

            createError(
                "Please login to access",
                401
            )
        )
    }

    const match = /^Bearer ([^\s]+)$/i.exec(
        authorization
    )

    if (!match) {

        return next(

            createError(
                "Invalid authorization header",
                401
            )
        )
    }

    try {

        const decoded = verifyAccessToken(match[1])

        req.user = {

            userId: decoded.userId,

            role: decoded.role,

            companyId: decoded.companyId

        }

        req.authExpiresAt = decoded.exp * 1000

        return next()

    } catch {

        return next(

            createError(

                "Invalid or expired token, please login again",

                401

            )
        )
    }
}

module.exports = validate