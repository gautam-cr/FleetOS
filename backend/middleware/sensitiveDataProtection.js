const {

    sanitizeResponse

} = require("../utils/sensitiveDataUtils")


// ==================== AUTHENTICATION RESPONSE EXCEPTION ====================

const isAccessTokenResponse = (
    req,
    res,
    body
) => {

    if (

        req.method !== "POST" ||

        res.statusCode !== 200 ||

        !body ||

        typeof body !== "object" ||

        Array.isArray(body) ||

        body.success !== true
    ) {

        return false
    }

    if (

        String(req.baseUrl).toLowerCase() !==
        "/api/auth"
    ) {

        return false
    }

    return [

        "/login",

        "/refresh"

    ].includes(req.route?.path)
}


// ==================== RESPONSE PROTECTION ====================

const sensitiveDataProtection = (
    req,
    res,
    next
) => {

    const originalJson = res.json

    res.json = function (body) {

        const allowAccessToken =
            isAccessTokenResponse(
                req,
                res,
                body
            )

        const safeBody = sanitizeResponse(

            body,

            {

                allowAccessToken
            }
        )

        return originalJson.call(
            this,
            safeBody
        )
    }

    next()
}


module.exports = sensitiveDataProtection