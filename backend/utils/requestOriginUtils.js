const getOriginSettings = () => ({
    nodeEnv: process.env.NODE_ENV || "development",
    port: Number(process.env.PORT || 5000),
    clientOrigin:
        process.env.CLIENT_ORIGIN ||
        "http://localhost:5173"
})

const isLocalDocumentationRequest = (req, port) => {

    const allowedAddresses = [
        "127.0.0.1",
        "::1",
        "::ffff:127.0.0.1"
    ]

    if (!allowedAddresses.includes(
        req.socket?.remoteAddress
    )) {
        return false
    }

    const allowedHosts = [
        `localhost:${port}`,
        `127.0.0.1:${port}`,
        `[::1]:${port}`
    ]

    if (Number(port) === 80) {
        allowedHosts.push(
            "localhost",
            "127.0.0.1",
            "[::1]"
        )
    }

    const host = String(
        req.headers?.host || ""
    ).toLowerCase()

    return allowedHosts.includes(host)
}

const isAllowedRequestOrigin = (
    req,
    origin,
    settings = getOriginSettings()
) => {

    // Existing frontend origin.

    if (origin === settings.clientOrigin) {
        return true
    }

    // Never extend allowed origins in production or test.

    if (settings.nodeEnv !== "development") {
        return false
    }

    // Additional origin must be the local API server.

    if (!isLocalDocumentationRequest(
        req,
        settings.port
    )) {
        return false
    }

    const fetchSite = req.headers?.["sec-fetch-site"]

    if (fetchSite && fetchSite !== "same-origin") {
        return false
    }

    const host = String(
        req.headers.host
    ).toLowerCase()

    const localOrigin = new URL(
        `http://${host}`
    ).origin

    return origin === localOrigin
}

module.exports = {
    getOriginSettings,
    isLocalDocumentationRequest,
    isAllowedRequestOrigin
}