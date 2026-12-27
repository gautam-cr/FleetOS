const geofenceConfig = require(
    "../config/geofence"
)

const {

    calculateHaversineDistance,

    roundNumber

} = require("./geoDistanceUtils")

const {

    getCoordinateFromPoint

} = require("./etaUtils")

// ==================== GPS ACCURACY ====================

const isGPSAccuracyAcceptable = gps => {

    return Boolean(

        gps &&

        Number.isFinite(
            gps.accuracyMeters
        ) &&

        gps.accuracyMeters >= 0 &&

        gps.accuracyMeters <=
            geofenceConfig.maxAccuracyMeters
    )
}

// ==================== CLASSIFY POSITION ====================

const classifyGeofencePosition = (
    center,
    radiusMeters,
    gps
) => {

    if (!gps) {

        return {

            position: "unknown",

            distanceMeters: null,

            reason: "GPS_NOT_AVAILABLE"
        }
    }

    const coordinate =
        getCoordinateFromPoint(
            gps.location
        )

    const distanceMeters =
        calculateHaversineDistance(
            center,
            coordinate
        )

    if (!isGPSAccuracyAcceptable(gps)) {

        return {

            position: "unknown",

            distanceMeters:
                roundNumber(distanceMeters),

            reason: "GPS_ACCURACY_UNACCEPTABLE"
        }
    }

    const accuracyMeters =
        gps.accuracyMeters

    const exitRadiusMeters =
        radiusMeters +
        geofenceConfig.exitBufferMeters

    // Entire accuracy range must be
    // inside the entry boundary.

    if (
        distanceMeters + accuracyMeters
        <= radiusMeters
    ) {

        return {

            position: "inside",

            distanceMeters:
                roundNumber(distanceMeters),

            reason: null
        }
    }

    // Entire accuracy range must be
    // outside the exit boundary.

    if (
        distanceMeters - accuracyMeters
        >= exitRadiusMeters
    ) {

        return {

            position: "outside",

            distanceMeters:
                roundNumber(distanceMeters),

            reason: null
        }
    }

    return {

        position: "uncertain",

        distanceMeters:
            roundNumber(distanceMeters),

        reason: "NEAR_GEOFENCE_BOUNDARY"
    }
}

// ==================== GPS FRESHNESS ====================

const getGPSFreshness = (
    gps,
    now = new Date()
) => {

    if (!gps) {

        return {

            isFresh: false,

            ageSeconds: null,

            reason: "GPS_NOT_AVAILABLE"
        }
    }

    const recordedAt = new Date(
        gps.recordedAt
    ).getTime()

    const ageMilliseconds =
        now.getTime() - recordedAt

    if (
        !Number.isFinite(ageMilliseconds) ||
        ageMilliseconds < -30000
    ) {

        return {

            isFresh: false,

            ageSeconds: null,

            reason: "INVALID_GPS_TIMESTAMP"
        }
    }

    const ageSeconds = Math.max(
        0,
        ageMilliseconds / 1000
    )

    const isFresh =
        ageSeconds <=
        geofenceConfig.maxGPSAgeSeconds

    return {

        isFresh,

        ageSeconds: roundNumber(
            ageSeconds
        ),

        reason: isFresh
            ? null
            : "GPS_LOCATION_STALE"
    }
}

// ==================== DETECT TRANSITION ====================

const detectGeofenceTransition = (
    center,
    radiusMeters,
    gpsHistory,
    now = new Date()
) => {

    const history = [...gpsHistory].sort(

        (a, b) =>

            new Date(a.recordedAt).getTime() -
            new Date(b.recordedAt).getTime()
    )

    const latestGPS =
        history[history.length - 1] || null

    const freshness = getGPSFreshness(
        latestGPS,
        now
    )

    const latestPosition =
        classifyGeofencePosition(
            center,
            radiusMeters,
            latestGPS
        )

    let stableState = "unknown"

    let lastTransition = null

    let previousObservationAt = null

    for (const gps of history) {

        const recordedAt = new Date(
            gps.recordedAt
        )

        const recordedMilliseconds =
            recordedAt.getTime()

        if (
            !Number.isFinite(
                recordedMilliseconds
            ) ||
            recordedMilliseconds >
                now.getTime() + 30000
        ) {
            continue
        }

        // Ignore duplicate timestamps.

        if (
            previousObservationAt !== null &&
            recordedMilliseconds <=
                previousObservationAt
        ) {
            continue
        }

        const classification =
            classifyGeofencePosition(
                center,
                radiusMeters,
                gps
            )

        if (
            classification.position ===
                "unknown" ||
            classification.position ===
                "uncertain"
        ) {

            continue
        }

        // Do not infer transitions across
        // excessively large observation gaps.

        if (
            previousObservationAt !== null &&
            recordedMilliseconds -
                previousObservationAt >
                geofenceConfig
                    .maxObservationGapSeconds *
                1000
        ) {

            stableState = "unknown"

            lastTransition = null
        }

        previousObservationAt =
            recordedMilliseconds

        const nextState =
            classification.position

        if (stableState === "unknown") {

            // Establish initial state without
            // inventing an entry or exit event.

            stableState = nextState

            continue
        }

        if (stableState === nextState) {
            continue
        }

        lastTransition = {

            eventType:
                nextState === "inside"
                    ? "entered"
                    : "exited",

            previousState: stableState,

            currentState: nextState,

            distanceMeters:
                classification.distanceMeters,

            recordedAt,

            gpsLocationId:
                gps._id || null
        }

        stableState = nextState
    }

    const detectionAvailable =
        freshness.isFresh &&
        latestPosition.position !== "unknown"

    const transitionDetected =
        detectionAvailable &&
        latestPosition.position !== "uncertain" &&
        lastTransition !== null &&
        new Date(
            lastTransition.recordedAt
        ).getTime() ===
        new Date(
            latestGPS.recordedAt
        ).getTime()

    return {

        detectionAvailable,

        currentPosition:
            detectionAvailable
                ? latestPosition.position
                : "unknown",

        lastKnownState: stableState,

        distanceMeters:
            latestPosition.distanceMeters,

        gpsFreshness: freshness,

        reason:
            freshness.reason ||
            latestPosition.reason,

        transitionDetected,

        transition:
            transitionDetected
                ? lastTransition
                : null,

        lastObservedTransition:
            lastTransition
    }
}

module.exports = {

    isGPSAccuracyAcceptable,

    classifyGeofencePosition,

    getGPSFreshness,

    detectGeofenceTransition
}