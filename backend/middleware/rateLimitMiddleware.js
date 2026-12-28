const {
    rateLimit,
    ipKeyGenerator
} = require("express-rate-limit")

const { createHash } = require("node:crypto")

const createError = require("../utils/createError")

const MINUTE = 60 * 1000

const HOUR = 60 * MINUTE

// ==================== DEFAULT LIMITS ====================

const DEFAULT_LIMITS = Object.freeze({

    api: 3000,

    loginIp: 30,

    loginAccount: 8,

    registration: 10,

    refresh: 120,

    gps: 120

})

// ==================== LIMITER FACTORY ====================

const createLimiter = ({

    identifier,

    windowMs,

    limit,

    message,

    keyGenerator,

    skipSuccessfulRequests = false

}) => {

    return rateLimit({

        identifier,

        windowMs,

        limit,

        standardHeaders: "draft-8",

        legacyHeaders: false,

        skipSuccessfulRequests,

        passOnStoreError: false,

        ...(keyGenerator ? { keyGenerator } : {}),

        skip: req => req.method === "OPTIONS",

        handler: (req, res, next) => {

            next(
                createError(message, 429)
            )
        }
    })
}

// ==================== LOGIN ACCOUNT KEY ====================

const getLoginAccountKey = req => {

    const email =

        typeof req.body?.email === "string"

            ? req.body.email.trim().toLowerCase()

            : ""

    const emailHash = createHash("sha256")

        .update(email)

        .digest("hex")

    return `${ipKeyGenerator(req.ip)}:${emailHash}`
}

// ==================== GPS USER KEY ====================

const getGPSUserKey = req => {

    if (!req.user?.userId || !req.user?.companyId) {

        throw createError(
            "Authenticated driver is required",
            401
        )
    }

    return `${req.user.companyId}:${req.user.userId}`
}

// ==================== CREATE RATE LIMITERS ====================

const createRateLimiters = (overrides = {}) => {

    const limits = {

        ...DEFAULT_LIMITS,

        ...overrides

    }

    for (const name of Object.keys(DEFAULT_LIMITS)) {

        if (
            !Number.isInteger(limits[name]) ||
            limits[name] < 1
        ) {

            throw new Error(
                `Invalid rate limit: ${name}`
            )
        }
    }

    // ==================== GENERAL API ====================

    const apiLimiter = createLimiter({

        identifier: "fleetos-api",

        windowMs: MINUTE,

        limit: limits.api,

        message:
            "Too many API requests. Please try again later."

    })

    // ==================== LOGIN IP ====================

    const loginIpLimiter = createLimiter({

        identifier: "fleetos-login-ip",

        windowMs: 15 * MINUTE,

        limit: limits.loginIp,

        skipSuccessfulRequests: true,

        message:
            "Too many failed login attempts. Please try again later."

    })

    // ==================== LOGIN ACCOUNT ====================

    const loginAccountLimiter = createLimiter({

        identifier: "fleetos-login-account",

        windowMs: 15 * MINUTE,

        limit: limits.loginAccount,

        skipSuccessfulRequests: true,

        keyGenerator: getLoginAccountKey,

        message:
            "Too many failed login attempts. Please try again later."

    })

    // ==================== COMPANY REGISTRATION ====================

    const registrationLimiter = createLimiter({

        identifier: "fleetos-registration",

        windowMs: HOUR,

        limit: limits.registration,

        message:
            "Too many registration requests. Please try again later."

    })

    // ==================== TOKEN REFRESH ====================

    const refreshLimiter = createLimiter({

        identifier: "fleetos-refresh",

        windowMs: 15 * MINUTE,

        limit: limits.refresh,

        message:
            "Too many token refresh requests. Please try again later."

    })

    // ==================== GPS INGESTION ====================

    const gpsLimiter = createLimiter({

        identifier: "fleetos-gps",

        windowMs: MINUTE,

        limit: limits.gps,

        keyGenerator: getGPSUserKey,

        message:
            "GPS update rate exceeded. Please reduce the update frequency."

    })

    return {

        apiLimiter,

        loginIpLimiter,

        loginAccountLimiter,

        registrationLimiter,

        refreshLimiter,

        gpsLimiter

    }
}

// ==================== APPLICATION INSTANCE ====================

const limiters = createRateLimiters()

module.exports = {

    ...limiters,

    createRateLimiters,

    DEFAULT_LIMITS

}