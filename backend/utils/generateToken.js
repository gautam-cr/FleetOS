const jwt = require("jsonwebtoken")
const crypto = require("crypto")

const generateAccessToken = (user) => {
    return jwt.sign({
        userId: user._id,
        role: user.role,
        companyId: user.companyId
    },
        process.env.ACCESS_TOKEN_SECRET,
        { expiresIn: "15m" }
    )
}

const generateRefreshToken = (user) => {
    return jwt.sign({
        userId: user._id,
        tokenId: crypto.randomUUID()
    },
        process.env.REFRESH_TOKEN_SECRET,
        { expiresIn: "7d" }
    )
}

const hashToken = (token) => {
    return crypto
        .createHash("sha256")
        .update(token)
        .digest("hex")
}

module.exports = {
    generateAccessToken,
    generateRefreshToken,
    hashToken
}