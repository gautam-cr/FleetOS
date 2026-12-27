
const jwt = require("jsonwebtoken")
const mongoose = require("mongoose")

const User = require("../models/userModel")
const Company = require("../models/companyModel")

const allowedRoles = [
    "super_admin",
    "company_admin",
    "dispatcher",
    "driver",
    "customer"
]


// ==================== SOCKET ERROR ====================

const createSocketError = (message, code) => {

    const error = new Error(message)

    error.data = {
        code
    }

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


        // Verify JWT signature and expiration.

        const decoded = jwt.verify(
            token,
            process.env.ACCESS_TOKEN_SECRET,
            {
                algorithms: ["HS256"]
            }
        )

        if (
            !mongoose.isObjectIdOrHexString(decoded.userId) ||
            !Number.isFinite(decoded.exp) ||
            !allowedRoles.includes(decoded.role)
        ) {

            return next(
                createSocketError(
                    "Invalid access token",
                    "INVALID_TOKEN"
                )
            )
        }


        // Retrieve current user information.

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


        // Reject tokens containing outdated roles.

        if (
            !allowedRoles.includes(user.role) ||
            decoded.role !== user.role
        ) {

            return next(
                createSocketError(
                    "User permissions have changed",
                    "TOKEN_OUTDATED"
                )
            )
        }


        let companyId = null


        // Verify tenant account.

        if (user.role !== "super_admin") {

            if (
                !user.companyId ||
                String(decoded.companyId) !==
                String(user.companyId)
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
        }


        // Verify token has not expired during DB queries.

        if (decoded.exp * 1000 <= Date.now()) {

            return next(
                createSocketError(
                    "Access token expired",
                    "TOKEN_EXPIRED"
                )
            )
        }


        // Store verified identity on the server.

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
            "Socket authentication failed:",
            error.message
        )

        return next(
            createSocketError(
                "Socket authentication failed",
                "AUTHENTICATION_FAILED"
            )
        )
    }
}


// ==================== EXPORT ====================

module.exports = socketAuth
