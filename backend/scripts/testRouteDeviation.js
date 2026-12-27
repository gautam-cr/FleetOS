require("dotenv").config()

const assert = require(
    "node:assert/strict"
)

const config = require(
    "../config/routeDeviation"
)

const {

    prepareRouteGeometry,

    calculateDistanceFromRoute,

    classifyRoutePosition,

    detectRouteDeviation

} = require(
    "../utils/routeDeviationUtils"
)

const geometry = {

    type: "LineString",

    coordinates: [

        [76.35, 10.1],

        [76.35, 10.11],

        [76.35, 10.12]
    ]
}

const preparedRoute =
    prepareRouteGeometry(
        geometry
    )

const now = new Date()

const accuracy = Math.min(

    5,

    config.maxAccuracyMeters
)

const required =
    config.confirmationReadings

const offRouteDistance =

    config.offRouteThresholdMeters +

    accuracy +

    100

const createGPS = (
    distanceEastMeters,
    secondsAgo,
    accuracyMeters = accuracy
) => ({

    location: {

        type: "Point",

        coordinates: [

            76.35 +

                distanceEastMeters /

                (
                    111195 *
                    Math.cos(
                        10.105 *
                        Math.PI / 180
                    )
                ),

            10.105
        ]
    },

    accuracyMeters,

    recordedAt: new Date(

        now.getTime() -

        secondsAgo * 1000
    )
})

const createHistory = (
    distances,
    endSecondsAgo = 0
) => distances.map(

    (distance, index) =>

        createGPS(

            distance,

            endSecondsAgo +
                distances.length -
                index - 1
        )
)

const onRouteReadings =
    Array(required).fill(0)

const offRouteReadings =
    Array(required).fill(
        offRouteDistance
    )

// ==================== TEST 1: SEGMENT DISTANCE ====================

const nearest =
    calculateDistanceFromRoute(

        preparedRoute,

        createGPS(0, 0)
    )

assert.ok(
    nearest.distanceMeters < 0.1
)

assert.equal(
    nearest.nearestSegmentIndex,
    0
)

const offset =
    calculateDistanceFromRoute(

        preparedRoute,

        createGPS(300, 0)
    )

assert.ok(

    Math.abs(
        offset.distanceMeters - 300
    ) < 1
)

console.log(
    "PASS: Accurate point-to-segment distance"
)

// ==================== TEST 2: DUPLICATE VERTICES ====================

const duplicateGeometry = {

    type: "LineString",

    coordinates: [

        [76.35, 10.1],

        [76.35, 10.1],

        [76.35, 10.11]
    ]
}

const duplicateResult =
    calculateDistanceFromRoute(

        prepareRouteGeometry(
            duplicateGeometry
        ),

        createGPS(0, 0)
    )

assert.ok(
    duplicateResult.distanceMeters <
    0.1
)

console.log(
    "PASS: Duplicate route vertices handled"
)

// ==================== TEST 3: CLASSIFICATION ====================

assert.equal(

    classifyRoutePosition(

        preparedRoute,

        createGPS(0, 0)

    ).position,

    "on_route"
)

assert.equal(

    classifyRoutePosition(

        preparedRoute,

        createGPS(
            offRouteDistance,
            0
        )

    ).position,

    "off_route"
)

const uncertainDistance =

    (
        config.onRouteThresholdMeters +

        config.offRouteThresholdMeters

    ) / 2

assert.equal(

    classifyRoutePosition(

        preparedRoute,

        createGPS(
            uncertainDistance,
            0
        )

    ).position,

    "uncertain"
)

console.log(
    "PASS: On-route, off-route and uncertain classification"
)

// ==================== TEST 4: SINGLE GPS SPIKE ====================

const spike =
    detectRouteDeviation(

        geometry,

        createHistory([

            ...onRouteReadings,

            offRouteDistance
        ]),

        now
    )

assert.equal(
    spike.confirmedState,
    "on_route"
)

assert.equal(
    spike.transitionDetected,
    false
)

console.log(
    "PASS: Single GPS spike does not trigger deviation"
)

// ==================== TEST 5: CONFIRMED DEVIATION ====================

const deviation =
    detectRouteDeviation(

        geometry,

        createHistory([

            ...onRouteReadings,

            ...offRouteReadings
        ]),

        now
    )

assert.equal(
    deviation.isDeviating,
    true
)

assert.equal(
    deviation.transitionDetected,
    true
)

assert.equal(

    deviation.transition.eventType,

    "route_deviation"
)

console.log(
    "PASS: Consecutive readings confirm deviation"
)

// ==================== TEST 6: ROUTE RECOVERY ====================

const recovery =
    detectRouteDeviation(

        geometry,

        createHistory([

            ...onRouteReadings,

            ...offRouteReadings,

            ...onRouteReadings
        ]),

        now
    )

assert.equal(
    recovery.isDeviating,
    false
)

assert.equal(
    recovery.transitionDetected,
    true
)

assert.equal(

    recovery.transition.eventType,

    "route_recovered"
)

console.log(
    "PASS: Route recovery confirmed"
)

// ==================== TEST 7: GPS RELIABILITY ====================

const inaccurate =
    detectRouteDeviation(

        geometry,

        [

            createGPS(

                offRouteDistance,

                0,

                config.maxAccuracyMeters + 1
            )
        ],

        now
    )

assert.equal(
    inaccurate.detectionAvailable,
    false
)

assert.equal(
    inaccurate.isDeviating,
    null
)

const stale =
    detectRouteDeviation(

        geometry,

        createHistory(

            offRouteReadings,

            config.maxGPSAgeSeconds + 1
        ),

        now
    )

assert.equal(
    stale.detectionAvailable,
    false
)

assert.equal(
    stale.reason,
    "GPS_LOCATION_STALE"
)

console.log(
    "PASS: Poor accuracy and stale GPS rejected"
)

// ==================== TEST 8: OBSERVATION GAP ====================

const gap =
    detectRouteDeviation(

        geometry,

        [

            ...createHistory(

                offRouteReadings,

                config.maxObservationGapSeconds + 1
            ),

            createGPS(
                offRouteDistance,
                0
            )
        ],

        now
    )

assert.equal(
    gap.confirmedState,
    "unknown"
)

assert.equal(
    gap.consecutiveReadings,
    1
)

assert.equal(
    gap.transitionDetected,
    false
)

console.log(
    "PASS: Large observation gaps reset confirmation"
)

// ==================== TEST 9: UNCERTAIN READING ====================

const interrupted =
    detectRouteDeviation(

        geometry,

        createHistory([

            ...onRouteReadings,

            ...Array(
                required - 1
            ).fill(
                offRouteDistance
            ),

            uncertainDistance,

            offRouteDistance
        ]),

        now
    )

assert.equal(
    interrupted.confirmedState,
    "on_route"
)

assert.equal(
    interrupted.consecutiveReadings,
    1
)

assert.equal(
    interrupted.transitionDetected,
    false
)

console.log(
    "PASS: Uncertain reading breaks confirmation sequence"
)

console.log(
    "\nAll Phase 11.8 route deviation utility tests passed"
)