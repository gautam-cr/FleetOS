const User = require("../models/userModel")

const Company = require("../models/companyModel")

const createError = require("../utils/createError")

const {

    getAuditActor

} = require("../services/auditLogServices")

const verifyAccount = async (req, res, next) => {

    if (!req.user) {

        return next(createError("Please login", 401))
    }

    const user = await User.findById(

        req.user.userId

    ).select("_id role companyId isActive")

    if (!user) {

        return next(createError("User not found", 401))
    }

    if (!user.isActive) {

        return next(

            createError("Account is deactivated", 403)

        )
    }

    // ==================== ROLE CONSISTENCY ====================

    if (req.user.role !== user.role) {

        return next(

            createError(

                "User permissions have changed. Refresh your access token.",

                401

            )
        )
    }

    // ==================== TENANT CONSISTENCY ====================

    const currentCompanyId =

        user.companyId == null

            ? null

            : String(user.companyId)

    if (req.user.companyId !== currentCompanyId) {

        return next(

            createError(

                "Company membership has changed. Please refresh your access token.",

                401

            )
        )
    }

    if (user.role === "super_admin") {

        if (currentCompanyId !== null) {

            return next(

                createError(

                    "Invalid platform administrator account",

                    403

                )
            )
        }

    } else {

        const company = await Company.findById(

            user.companyId

        ).select("_id isActive")

        if (!company || !company.isActive) {

            return next(

                createError("Company is inactive", 403)

            )
        }
    }

    // ==================== EXPIRATION RECHECK ====================

    if (req.authExpiresAt <= Date.now()) {

        return next(

            createError("Access token expired", 401)

        )
    }

    // ==================== VERIFIED USER ====================

    req.user = {

        userId: user._id,

        role: user.role,

        companyId: user.companyId

    }

    // ==================== TRUSTED AUDIT ACTOR ====================

    req.auditActor = getAuditActor(user)

    return next()
}

module.exports = verifyAccount