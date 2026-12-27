const readPositiveInteger = (
    value, fallback, field, max
) => {

    if (value === undefined) {
        return fallback
    }

    if (!/^[1-9]\d*$/.test(value)) {
        throw new Error(`Invalid ${field}`)
    }

    const number = Number(value)

    if (
        !Number.isSafeInteger(number) ||
        number > max
    ) {
        throw new Error(`Invalid ${field}`)
    }

    return number
}

const rawBaseUrl =
    process.env.OSRM_BASE_URL ||
    "https://router.project-osrm.org"

const parsedUrl = new URL(rawBaseUrl)

if (
    !["http:", "https:"].includes(parsedUrl.protocol) ||
    parsedUrl.username ||
    parsedUrl.password ||
    parsedUrl.search ||
    parsedUrl.hash
) {
    throw new Error("Invalid OSRM_BASE_URL")
}

const baseUrl = parsedUrl.toString().replace(/\/+$/, "")

const profile =
    process.env.OSRM_PROFILE || "driving"

if (profile !== "driving") {
    throw new Error("Unsupported OSRM routing profile")
}

const timeoutMs = readPositiveInteger(
    process.env.OSRM_TIMEOUT_MS,
    10000,
    "OSRM_TIMEOUT_MS",
    60000
)

const maxWaypoints = readPositiveInteger(
    process.env.OSRM_MAX_WAYPOINTS,
    25,
    "OSRM_MAX_WAYPOINTS",
    100
)

if (maxWaypoints < 2) {
    throw new Error(
        "OSRM_MAX_WAYPOINTS must be at least 2"
    )
}

module.exports = Object.freeze({
    baseUrl,
    profile,
    timeoutMs,
    maxWaypoints
})