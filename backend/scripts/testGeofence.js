require("dotenv").config()

const assert = require("node:assert/strict")

const geofenceConfig = require(
    "../config/geofence"
)

const {

    classifyGeofencePosition,

    detectGeofenceTransition

} = require("../utils/geofenceUtils")

const center = {

    latitude: 10.1,

    longitude: 76.35
}

const radius =
    geofenceConfig.pickupRadiusMeters

const now = new Date()

const accuracy = Math.min(

    5,

    geofenceConfig.maxAccuracyMeters
)

const createGPS = (
    distanceNorthMeters,
    secondsAgo,
    accuracyMeters = accuracy
) => ({

    location: {

        type: "Point",

        coordinates: [

            center.longitude,

            center.latitude +
                distanceNorthMeters /
                111195
        ]
    },

    accuracyMeters,

    recordedAt: new Date(

        now.getTime() -
        secondsAgo * 1000
    )
})

const inside = createGPS(

    0,

    0
)

const outside = createGPS(

    radius +
        geofenceConfig.exitBufferMeters +
        accuracy +
        100,

    0
)

const uncertain = createGPS(

    radius +
        geofenceConfig.exitBufferMeters / 2,

    0
)

// ==================== TEST 1: CLASSIFICATION ====================

assert.equal(

    classifyGeofencePosition(
        center,
        radius,
        inside
    ).position,

    "inside"
)

assert.equal(

    classifyGeofencePosition(
        center,
        radius,
        outside
    ).position,

    "outside"
)

assert.equal(

    classifyGeofencePosition(
        center,
        radius,
        uncertain
    ).position,

    "uncertain"
)

console.log(
    "PASS: Inside, outside and uncertain classification"
)

// ==================== TEST 2: INITIAL STATE ====================

const initial =
    detectGeofenceTransition(

        center,

        radius,

        [inside],

        now
    )

assert.equal(
    initial.lastKnownState,
    "inside"
)

assert.equal(
    initial.transitionDetected,
    false
)

console.log(
    "PASS: Initial observation does not generate false entry"
)

// ==================== TEST 3: ENTRY ====================

const entry =
    detectGeofenceTransition(

        center,

        radius,

        [

            createGPS(

                radius +
                    geofenceConfig.exitBufferMeters +
                    accuracy +
                    100,

                10
            ),

            inside
        ],

        now
    )

assert.equal(
    entry.transitionDetected,
    true
)

assert.equal(
    entry.transition.eventType,
    "entered"
)

console.log(
    "PASS: Geofence entry detected"
)

// ==================== TEST 4: EXIT ====================

const exit =
    detectGeofenceTransition(

        center,

        radius,

        [

            createGPS(0, 10),

            outside
        ],

        now
    )

assert.equal(
    exit.transitionDetected,
    true
)

assert.equal(
    exit.transition.eventType,
    "exited"
)

console.log(
    "PASS: Geofence exit detected"
)

// ==================== TEST 5: BOUNDARY BUFFER ====================

const boundary =
    detectGeofenceTransition(

        center,

        radius,

        [

            createGPS(0, 10),

            uncertain
        ],

        now
    )

assert.equal(
    boundary.lastKnownState,
    "inside"
)

assert.equal(
    boundary.transitionDetected,
    false
)

console.log(
    "PASS: Boundary jitter protection"
)

// ==================== TEST 6: POOR ACCURACY ====================

const inaccurate =
    detectGeofenceTransition(

        center,

        radius,

        [

            createGPS(

                0,

                0,

                geofenceConfig
                    .maxAccuracyMeters + 1
            )
        ],

        now
    )

assert.equal(
    inaccurate.detectionAvailable,
    false
)

assert.equal(
    inaccurate.transitionDetected,
    false
)

console.log(
    "PASS: Poor GPS accuracy rejected"
)

// ==================== TEST 7: STALE GPS ====================

const stale =
    detectGeofenceTransition(

        center,

        radius,

        [

            createGPS(

                0,

                geofenceConfig
                    .maxGPSAgeSeconds + 1
            )
        ],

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
    "PASS: Stale GPS rejected"
)

// ==================== TEST 8: OBSERVATION GAP ====================

const observationGap =
    detectGeofenceTransition(

        center,

        radius,

        [

            createGPS(

                radius +
                    geofenceConfig.exitBufferMeters +
                    accuracy +
                    100,

                geofenceConfig
                    .maxObservationGapSeconds + 1
            ),

            inside
        ],

        now
    )

assert.equal(
    observationGap.lastKnownState,
    "inside"
)

assert.equal(
    observationGap.transitionDetected,
    false
)

console.log(
    "PASS: No transition inferred across large GPS gaps"
)

console.log(
    "\nAll Phase 11.7 geofence utility tests passed"
)