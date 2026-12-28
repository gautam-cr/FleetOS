const jwt = require("jsonwebtoken")
const crypto = require("node:crypto")

const ISSUER = "fleetos"

const ACCESS_AUDIENCE = "fleetos-api"

const REFRESH_AUDIENCE = "fleetos-refresh"

const ACCESS_LIFETIME = 15 * 60

const REFRESH_LIFETIME = 7 * 24 * 60 * 60

const ALLOWED_ROLES = [

    "super_admin",

    "company_admin",

    "dispatcher",

    "driver",

    "customer"

]

const isObjectId = value => {

    return (

        typeof value === "string" &&

        /^[a-fA-F0-9]{24}$/.test(value)

    )
}

// ==================== GENERATE ACCESS TOKEN ====================

const generateAccessToken = user => {

    const userId = String(user._id)

    const companyId =

        user.companyId == null

            ? null

            : String(user.companyId)

    if (
        !isObjectId(userId) ||
        !ALLOWED_ROLES.includes(user.role)
    ) {
        throw new Error("Invalid token identity")
    }

    if (

        user.role === "super_admin"

            ? companyId !== null

            : !isObjectId(companyId)

    ) {
        throw new Error("Invalid token company")
    }

    return jwt.sign({

        userId,

        role: user.role,

        companyId,

        tokenType: "access"

    },

        process.env.ACCESS_TOKEN_SECRET,

        {

            algorithm: "HS256",

            issuer: ISSUER,

            audience: ACCESS_AUDIENCE,

            expiresIn: ACCESS_LIFETIME

        }
    )
}

// ==================== GENERATE REFRESH TOKEN ====================

const generateRefreshToken = user => {

    const userId = String(user._id)

    if (!isObjectId(userId)) {

        throw new Error("Invalid refresh token identity")
    }

    return jwt.sign({

        userId,

        tokenId: crypto.randomUUID(),

        tokenType: "refresh"

    },

        process.env.REFRESH_TOKEN_SECRET,

        {

            algorithm: "HS256",

            issuer: ISSUER,

            audience: REFRESH_AUDIENCE,

            expiresIn: REFRESH_LIFETIME

        }
    )
}

// ==================== COMMON CLAIM VALIDATION ====================

const verifyToken = (

    token,

    secret,

    audience,

    tokenType,

    maximumLifetime

) => {

    if (

        typeof token !== "string" ||

        !token.length ||

        token.length > 4096

    ) {

        throw new jwt.JsonWebTokenError(
            "Invalid token"
        )
    }

    const decoded = jwt.verify(

        token,

        secret,

        {

            algorithms: ["HS256"],

            issuer: ISSUER,

            audience

        }
    )

    const now = Math.floor(Date.now() / 1000)

    if (

        !decoded ||

        typeof decoded !== "object" ||

        decoded.tokenType !== tokenType ||

        decoded.aud !== audience ||

        !isObjectId(decoded.userId) ||

        !Number.isSafeInteger(decoded.iat) ||

        !Number.isSafeInteger(decoded.exp) ||

        decoded.iat > now + 5 ||

        decoded.exp <= decoded.iat ||

        decoded.exp - decoded.iat > maximumLifetime

    ) {

        throw new jwt.JsonWebTokenError(
            "Invalid token claims"
        )
    }

    return decoded
}

// ==================== VERIFY ACCESS TOKEN ====================

const verifyAccessToken = token => {

    const decoded = verifyToken(

        token,

        process.env.ACCESS_TOKEN_SECRET,

        ACCESS_AUDIENCE,

        "access",

        ACCESS_LIFETIME

    )

    if (!ALLOWED_ROLES.includes(decoded.role)) {

        throw new jwt.JsonWebTokenError(
            "Invalid access token role"
        )
    }

    if (

        decoded.role === "super_admin"

            ? decoded.companyId !== null

            : !isObjectId(decoded.companyId)

    ) {

        throw new jwt.JsonWebTokenError(
            "Invalid access token company"
        )
    }

    return decoded
}

// ==================== VERIFY REFRESH TOKEN ====================

const verifyRefreshToken = token => {

    const decoded = verifyToken(

        token,

        process.env.REFRESH_TOKEN_SECRET,

        REFRESH_AUDIENCE,

        "refresh",

        REFRESH_LIFETIME

    )

    const uuidPattern =
        /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i

    if (

        typeof decoded.tokenId !== "string" ||

        !uuidPattern.test(decoded.tokenId)

    ) {

        throw new jwt.JsonWebTokenError(
            "Invalid refresh token identifier"
        )
    }

    return decoded
}

// ==================== HASH TOKEN ====================

const hashToken = token => {

    return crypto

        .createHash("sha256")

        .update(token)

        .digest("hex")
}

module.exports = {

    generateAccessToken,

    generateRefreshToken,

    verifyAccessToken,

    verifyRefreshToken,

    hashToken

}