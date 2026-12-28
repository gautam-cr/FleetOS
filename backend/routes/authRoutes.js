const express = require("express")

const router = express.Router()

const validate = require("../middleware/validateToken")

const verifyAccount = require("../middleware/verifyAccount")

const createError = require("../utils/createError")

const {

    loginIpLimiter,

    loginAccountLimiter,

    registrationLimiter,

    refreshLimiter

} = require("../middleware/rateLimitMiddleware")

const {

    registerCompany,

    login,

    getCurrentUser,

    refresh,

    logout

} = require("../controllers/authController")

// ==================== AUTH REQUEST PROTECTION ====================

const protectAuthRequest = (req, res, next) => {

    const allowedOrigin =

        process.env.CLIENT_ORIGIN ||

        "http://localhost:5173"

    const origin = req.get("Origin")

    const referer = req.get("Referer")

    const fetchSite = req.get("Sec-Fetch-Site")

    if (fetchSite === "cross-site") {

        return next(

            createError(

                "Cross-site authentication request denied",

                403

            )
        )
    }

    if (origin && origin !== allowedOrigin) {

        return next(

            createError(

                "Authentication origin is not allowed",

                403

            )
        )
    }

    if (!origin && referer) {

        let refererOrigin

        try {

            refererOrigin = new URL(referer).origin

        } catch {

            return next(

                createError(
                    "Invalid authentication referer",
                    403
                )
            )
        }

        if (refererOrigin !== allowedOrigin) {

            return next(

                createError(
                    "Authentication referer is not allowed",
                    403
                )
            )
        }
    }

    if (

        !origin &&

        !referer &&

        fetchSite &&

        !["same-origin", "none"].includes(fetchSite)

    ) {

        return next(

            createError(

                "Unverified authentication origin",

                403

            )
        )
    }

    // Non-browser API clients such as Thunder Client
    // may not provide browser origin metadata.

    return next()
}

// ==================== REGISTER COMPANY ====================

router.post(

    "/register-company",

    protectAuthRequest,

    registrationLimiter,

    registerCompany

)

// ==================== LOGIN ====================

router.post(

    "/login",

    protectAuthRequest,

    loginIpLimiter,

    loginAccountLimiter,

    login

)

// ==================== CURRENT USER ====================

router.get(

    "/me",

    validate,

    verifyAccount,

    getCurrentUser

)

// ==================== REFRESH TOKEN ====================

router.post(

    "/refresh",

    protectAuthRequest,

    refreshLimiter,

    refresh

)

// ==================== LOGOUT ====================

router.post(

    "/logout",

    protectAuthRequest,

    logout

)

module.exports = router