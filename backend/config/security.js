const getSecurityConfig = (env = process.env) => {

    const nodeEnv = env.NODE_ENV || "development"

    const allowedEnvironments = [
        "development",
        "production",
        "test"
    ]

    if (!allowedEnvironments.includes(nodeEnv)) {
        throw new Error("Invalid NODE_ENV")
    }

    const isProduction = nodeEnv === "production"

    // ==================== PORT ====================

    const rawPort = env.PORT || "5000"

    if (!/^\d+$/.test(rawPort)) {
        throw new Error("Invalid PORT")
    }

    const port = Number(rawPort)

    if (port < 1 || port > 65535) {
        throw new Error("PORT must be between 1 and 65535")
    }

    // ==================== DATABASE ====================

    if (
        typeof env.CONNECTION_STRING !== "string" ||
        !env.CONNECTION_STRING.trim()
    ) {
        throw new Error("CONNECTION_STRING is required")
    }

    // ==================== JWT SECRETS ====================

    const requiredSecrets = [
        "ACCESS_TOKEN_SECRET",
        "REFRESH_TOKEN_SECRET"
    ]

    const warnings = []

    for (const secretName of requiredSecrets) {

        const secret = env[secretName]

        if (
            typeof secret !== "string" ||
            !secret.trim()
        ) {
            throw new Error(`${secretName} is required`)
        }

        if (Buffer.byteLength(secret, "utf8") < 32) {

            if (isProduction) {
                throw new Error(
                    `${secretName} must contain at least 32 bytes`
                )
            }

            warnings.push(
                `${secretName} should contain at least 32 bytes before deployment`
            )
        }
    }

    if (
        env.ACCESS_TOKEN_SECRET ===
        env.REFRESH_TOKEN_SECRET
    ) {
        throw new Error(
            "Access and refresh token secrets must be different"
        )
    }

    // ==================== CLIENT ORIGIN ====================

    if (isProduction && !env.CLIENT_ORIGIN) {
        throw new Error(
            "CLIENT_ORIGIN is required in production"
        )
    }

    const clientOrigin =
        env.CLIENT_ORIGIN ||
        "http://localhost:5173"

    let parsedOrigin

    try {
        parsedOrigin = new URL(clientOrigin)
    } catch {
        throw new Error("Invalid CLIENT_ORIGIN")
    }

    if (
        !["http:", "https:"].includes(parsedOrigin.protocol) ||
        parsedOrigin.origin !== clientOrigin
    ) {
        throw new Error(
            "CLIENT_ORIGIN must be a valid HTTP or HTTPS origin without a path"
        )
    }

    if (
        isProduction &&
        parsedOrigin.protocol !== "https:"
    ) {
        throw new Error(
            "Production CLIENT_ORIGIN must use HTTPS"
        )
    }

    // ==================== CONFIGURATION ====================

    return Object.freeze({

        nodeEnv,

        isProduction,

        port,

        clientOrigin,

        jsonLimit: "100kb",

        urlEncodedLimit: "100kb",

        parameterLimit: 1000,

        warnings: Object.freeze(warnings)

    })
}

module.exports = {
    getSecurityConfig
}