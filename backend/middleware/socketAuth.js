const User = require("../models/userModel")

const Company = require("../models/companyModel")

const {

    verifyAccessToken

} = require("../utils/generateToken")

// ==================== SOCKET ERROR ====================

const createSocketError = (message, code) => {

    const error = new Error(message)

    error.data = { code }

    return error
}

// ==================== SOCKET AUTHENTICATION ====================

const socketAuth = async (socket, next) => {

    try {

        const token = socket.handshake.auth?.token

        if (

            typeof token !== "string" ||

            !token.trim()

        ) {

            return next(

                createSocketError(

                    "Access token required",

                    "TOKEN_REQUIRED"

                )
            )
        }

        const decoded = verifyAccessToken(token)

        const user = await User.findOne({

            _id: decoded.userId,

            isActive: true

        }).select(

            "_id name role companyId isActive"

        ).lean()

        if (!user) {

            return next(

                createSocketError(

                    "User account is unavailable",

                    "ACCOUNT_UNAVAILABLE"

                )
            )
        }

        if (decoded.role !== user.role) {

            return next(

                createSocketError(

                    "User permissions have changed",

                    "TOKEN_OUTDATED"

                )
            )
        }

        let companyId = null

        if (user.role !== "super_admin") {

            if (

                !user.companyId ||

                decoded.companyId !== String(user.companyId)

            ) {

                return next(

                    createSocketError(

                        "Invalid company membership",

                        "INVALID_COMPANY"

                    )
                )
            }

            const company = await Company.findOne({

                _id: user.companyId,

                isActive: true

            }).select("_id").lean()

            if (!company) {

                return next(

                    createSocketError(

                        "Company account is unavailable",

                        "COMPANY_UNAVAILABLE"

                    )
                )
            }

            companyId = String(company._id)

        } else if (user.companyId != null) {

            return next(

                createSocketError(

                    "Invalid platform administrator account",

                    "INVALID_COMPANY"

                )
            )
        }

        if (decoded.exp * 1000 <= Date.now()) {

            return next(

                createSocketError(

                    "Access token expired",

                    "TOKEN_EXPIRED"

                )
            )
        }

        socket.data.user = {

            userId: String(user._id),

            name: user.name,

            role: user.role,

            companyId,

            expiresAt: decoded.exp * 1000

        }

        return next()

    } catch (error) {

        if (error.name === "TokenExpiredError") {

            return next(

                createSocketError(

                    "Access token expired",

                    "TOKEN_EXPIRED"

                )
            )
        }

        if (

            error.name === "JsonWebTokenError" ||

            error.name === "NotBeforeError"

        ) {

            return next(

                createSocketError(

                    "Invalid access token",

                    "INVALID_TOKEN"

                )
            )
        }

        console.error(
            "Socket authentication failed"
        )

        return next(

            createSocketError(

                "Socket authentication failed",

                "AUTHENTICATION_FAILED"

            )
        )
    }
}

module.exports = socketAuth