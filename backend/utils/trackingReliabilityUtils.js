
const readThreshold = (value, fallback) => {

    if (value === undefined) return fallback

    const number = Number(value)

    if (
        !Number.isSafeInteger(number) ||
        number <= 0
    ) {

        throw new Error(
            "Invalid GPS tracking threshold"
        )
    }

    return number
}


// ==================== TRACKING THRESHOLDS ====================

const LIVE_THRESHOLD_SECONDS = readThreshold(
    process.env.GPS_LIVE_THRESHOLD_SECONDS,
    30
)

const STALE_THRESHOLD_SECONDS = readThreshold(
    process.env.GPS_STALE_THRESHOLD_SECONDS,
    120
)

if (
    STALE_THRESHOLD_SECONDS <=
    LIVE_THRESHOLD_SECONDS
) {

    throw new Error(
        "GPS stale threshold must exceed live threshold"
    )
}


// ==================== CALCULATE TRACKING STATUS ====================

const getTrackingReliability = (
    location,
    trackingActive = true,
    now = new Date()
) => {

    const currentTime = now.getTime()

    const recordedTime = location?.recordedAt
        ? new Date(location.recordedAt).getTime()
        : NaN

    const hasLocation = Number.isFinite(
        recordedTime
    )

    const ageMilliseconds = hasLocation

        ? Math.max(
            0,
            currentTime - recordedTime
        )

        : null

    const ageSeconds = hasLocation

        ? Math.floor(ageMilliseconds / 1000)

        : null

    let trackingStatus


    // Tracking is not currently permitted.

    if (!trackingActive) {

        trackingStatus = "inactive"

    } else if (!hasLocation) {

        trackingStatus = "no_data"

    } else if (
        ageMilliseconds <=
        LIVE_THRESHOLD_SECONDS * 1000
    ) {

        trackingStatus = "live"

    } else if (
        ageMilliseconds <=
        STALE_THRESHOLD_SECONDS * 1000
    ) {

        trackingStatus = "delayed"

    } else {

        trackingStatus = "stale"
    }


    return {

        trackingStatus,

        trackingActive,

        isStale: trackingStatus === "stale",

        ageSeconds,

        lastRecordedAt: hasLocation

            ? new Date(recordedTime).toISOString()

            : null,

        evaluatedAt: now.toISOString(),

        liveThresholdSeconds:
            LIVE_THRESHOLD_SECONDS,

        staleThresholdSeconds:
            STALE_THRESHOLD_SECONDS
    }
}


// ==================== EXPORT ====================

module.exports = {

    getTrackingReliability
}
