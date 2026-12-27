const createError = require("./createError")

const config = require(
    "../config/routeDeviation"
)

const {
    roundNumber
} = require("./geoDistanceUtils")

const {
    getCoordinateFromPoint
} = require("./etaUtils")

const EARTH_RADIUS_METERS = 6371008.8

const EPSILON = 1e-12

const toRadians = degrees =>
    degrees * Math.PI / 180

const toDegrees = radians =>
    radians * 180 / Math.PI

const clamp = value =>
    Math.max(-1, Math.min(1, value))

// ==================== VECTOR OPERATIONS ====================

const dot = (a, b) =>
    a[0] * b[0] +
    a[1] * b[1] +
    a[2] * b[2]

const cross = (a, b) => [

    a[1] * b[2] - a[2] * b[1],

    a[2] * b[0] - a[0] * b[2],

    a[0] * b[1] - a[1] * b[0]
]

const magnitude = vector =>
    Math.hypot(...vector)

const scale = (vector, factor) =>
    vector.map(value => value * factor)

const subtract = (a, b) =>
    a.map((value, index) =>
        value - b[index]
    )

const normalize = vector => {

    const length = magnitude(vector)

    if (length < EPSILON) {
        return null
    }

    return scale(vector, 1 / length)
}

const angularDistance = (a, b) =>
    Math.atan2(
        magnitude(cross(a, b)),
        clamp(dot(a, b))
    )

// ==================== COORDINATE CONVERSION ====================

const coordinateToVector = coordinate => {

    const latitude = toRadians(
        coordinate.latitude
    )

    const longitude = toRadians(
        coordinate.longitude
    )

    return [

        Math.cos(latitude) *
            Math.cos(longitude),

        Math.cos(latitude) *
            Math.sin(longitude),

        Math.sin(latitude)
    ]
}

const vectorToCoordinate = vector => ({

    latitude: toDegrees(
        Math.atan2(
            vector[2],
            Math.hypot(
                vector[0],
                vector[1]
            )
        )
    ),

    longitude: toDegrees(
        Math.atan2(
            vector[1],
            vector[0]
        )
    )
})

// ==================== PREPARE ROUTE GEOMETRY ====================

const prepareRouteGeometry = geometry => {

    if (
        geometry?.type !== "LineString" ||
        !Array.isArray(
            geometry.coordinates
        ) ||
        geometry.coordinates.length < 2 ||
        geometry.coordinates.length > 100000
    ) {
        throw createError(
            "Invalid stored route geometry",
            409
        )
    }

    return geometry.coordinates.map(
        coordinates => {

            const coordinate =
                getCoordinateFromPoint({

                    type: "Point",

                    coordinates
                })

            return coordinateToVector(
                coordinate
            )
        }
    )
}

// ==================== NEAREST POINT ON SEGMENT ====================

const nearestPointOnSegment = (
    point, start, end
) => {

    const startDistance =
        angularDistance(point, start)

    const endDistance =
        angularDistance(point, end)

    let nearest = startDistance <= endDistance

        ? {
            vector: start,
            angle: startDistance
        }

        : {
            vector: end,
            angle: endDistance
        }

    const segmentAngle =
        angularDistance(start, end)

    // Duplicate vertices represent
    // zero-length segments.

    if (segmentAngle < EPSILON) {
        return nearest
    }

    // Antipodal endpoints do not define
    // a unique shortest spherical segment.

    if (
        Math.PI - segmentAngle <
        EPSILON
    ) {
        throw createError(
            "Invalid antipodal route segment",
            409
        )
    }

    const normal = normalize(
        cross(start, end)
    )

    if (!normal) {
        return nearest
    }

    const projected = normalize(

        subtract(

            point,

            scale(
                normal,
                dot(point, normal)
            )
        )
    )

    if (!projected) {
        return nearest
    }

    // Check both possible projections.

    const candidates = [

        projected,

        scale(projected, -1)
    ]

    for (const candidate of candidates) {

        const fromStart =
            angularDistance(
                start,
                candidate
            )

        const toEnd =
            angularDistance(
                candidate,
                end
            )

        const liesOnSegment =

            Math.abs(

                fromStart +
                toEnd -
                segmentAngle

            ) <= 1e-10

        if (!liesOnSegment) {
            continue
        }

        const angle =
            angularDistance(
                point,
                candidate
            )

        if (angle < nearest.angle) {

            nearest = {

                vector: candidate,

                angle
            }
        }
    }

    return nearest
}

// ==================== DISTANCE FROM ROUTE ====================

const calculateDistanceFromRoute = (
    preparedRoute,
    gps
) => {

    const coordinate =
        getCoordinateFromPoint(
            gps.location
        )

    const point =
        coordinateToVector(
            coordinate
        )

    let best = null

    for (
        let index = 0;
        index < preparedRoute.length - 1;
        index++
    ) {

        const candidate =
            nearestPointOnSegment(

                point,

                preparedRoute[index],

                preparedRoute[index + 1]
            )

        if (
            best === null ||
            candidate.angle < best.angle
        ) {

            best = {

                ...candidate,

                segmentIndex: index
            }
        }
    }

    return {

        distanceMeters:
            best.angle *
            EARTH_RADIUS_METERS,

        nearestSegmentIndex:
            best.segmentIndex,

        nearestRoutePoint:
            vectorToCoordinate(
                best.vector
            )
    }
}

// ==================== CLASSIFY GPS OBSERVATION ====================

const classifyRoutePosition = (
    preparedRoute,
    gps
) => {

    if (!gps) {

        return {

            position: "unknown",

            distanceMeters: null,

            nearestSegmentIndex: null,

            nearestRoutePoint: null,

            reason: "GPS_NOT_AVAILABLE"
        }
    }

    if (
        !Number.isFinite(
            gps.accuracyMeters
        ) ||
        gps.accuracyMeters < 0 ||
        gps.accuracyMeters >
            config.maxAccuracyMeters
    ) {

        return {

            position: "unknown",

            distanceMeters: null,

            nearestSegmentIndex: null,

            nearestRoutePoint: null,

            reason: "GPS_ACCURACY_UNACCEPTABLE"
        }
    }

    const result =
        calculateDistanceFromRoute(
            preparedRoute,
            gps
        )

    const distance =
        result.distanceMeters

    const accuracy =
        gps.accuracyMeters

    let position = "uncertain"

    if (
        distance + accuracy <=
        config.onRouteThresholdMeters
    ) {

        position = "on_route"
    }

    else if (
        distance - accuracy >=
        config.offRouteThresholdMeters
    ) {

        position = "off_route"
    }

    return {

        ...result,

        distanceMeters:
            roundNumber(distance),

        position,

        reason:
            position === "uncertain"
                ? "NEAR_ROUTE_BOUNDARY"
                : null
    }
}

// ==================== DETECT ROUTE DEVIATION ====================

const detectRouteDeviation = (
    geometry,
    gpsHistory,
    now = new Date()
) => {

    const preparedRoute =
        prepareRouteGeometry(
            geometry
        )

    const history = [...gpsHistory]

        .filter(gps =>

            Number.isFinite(
                new Date(
                    gps.recordedAt
                ).getTime()
            ) &&

            new Date(
                gps.recordedAt
            ).getTime() <=
                now.getTime() + 30000
        )

        .sort((a, b) =>

            new Date(a.recordedAt) -
            new Date(b.recordedAt)
        )

    const latestGPS =
        history[history.length - 1] ||
        null

    let confirmedState = "unknown"

    let candidateState = null

    let consecutiveReadings = 0

    let previousTimestamp = null

    let lastTransition = null

    let latestClassification = null

    for (const gps of history) {

        const timestamp = new Date(
            gps.recordedAt
        ).getTime()

        if (
            previousTimestamp !== null &&
            timestamp <= previousTimestamp
        ) {
            continue
        }

        if (
            previousTimestamp !== null &&

            timestamp -
                previousTimestamp >

                config.maxObservationGapSeconds *
                1000
        ) {

            confirmedState = "unknown"

            candidateState = null

            consecutiveReadings = 0

            lastTransition = null
        }

        previousTimestamp = timestamp

        const classification =
            classifyRoutePosition(

                preparedRoute,

                gps
            )

        latestClassification =
            classification

        const position =
            classification.position

        // Uncertain or inaccurate readings
        // break the confirmation sequence.

        if (
            position === "unknown" ||
            position === "uncertain"
        ) {

            candidateState = null

            consecutiveReadings = 0

            continue
        }

        if (candidateState === position) {

            consecutiveReadings++
        }

        else {

            candidateState = position

            consecutiveReadings = 1
        }

        if (
            consecutiveReadings <
            config.confirmationReadings
        ) {
            continue
        }

        if (
            confirmedState === position
        ) {
            continue
        }

        const previousState =
            confirmedState

        confirmedState = position

        // Establish an initial on-route state
        // without generating a recovery event.

        if (
            previousState === "unknown" &&
            position === "on_route"
        ) {
            continue
        }

        lastTransition = {

            eventType:

                position === "off_route"

                    ? "route_deviation"

                    : "route_recovered",

            previousState,

            currentState:
                confirmedState,

            distanceMeters:
                classification.distanceMeters,

            recordedAt:
                gps.recordedAt,

            gpsLocationId:
                gps._id || null
        }
    }

    const classification =
        latestClassification ||

        classifyRoutePosition(
            preparedRoute,
            null
        )

    const ageSeconds = latestGPS

        ? Math.max(

            0,

            (
                now.getTime() -

                new Date(
                    latestGPS.recordedAt
                ).getTime()

            ) / 1000
        )

        : null

    const isFresh =

        ageSeconds !== null &&

        ageSeconds <=
            config.maxGPSAgeSeconds

    const detectionAvailable =

        isFresh &&

        classification.position !==
            "unknown"

    const transitionDetected =

        detectionAvailable &&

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

                ? classification.position

                : "unknown",

        confirmedState:
            detectionAvailable

                ? confirmedState

                : "unknown",

        lastKnownState:
            confirmedState,

        isDeviating:

            detectionAvailable &&
            confirmedState !== "unknown"

                ? confirmedState === "off_route"

                : null,

        distanceFromRouteMeters:
            classification.distanceMeters,

        nearestSegmentIndex:
            classification.nearestSegmentIndex,

        nearestRoutePoint:
            classification.nearestRoutePoint,

        candidateState,

        consecutiveReadings,

        requiredConfirmationReadings:
            config.confirmationReadings,

        gpsFreshness: {

            isFresh,

            ageSeconds:

                ageSeconds === null

                    ? null

                    : roundNumber(
                        ageSeconds
                    )
        },

        reason:

            !latestGPS

                ? "GPS_NOT_AVAILABLE"

                : !isFresh

                    ? "GPS_LOCATION_STALE"

                    : classification.reason,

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

    prepareRouteGeometry,

    calculateDistanceFromRoute,

    classifyRoutePosition,

    detectRouteDeviation
}