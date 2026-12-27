
require("dotenv").config()

const assert = require("node:assert/strict")

const {
    getTrackingReliability
} = require("../utils/trackingReliabilityUtils")


const now = new Date()

const settings = getTrackingReliability(
    null,
    true,
    now
)

const liveThreshold =
    settings.liveThresholdSeconds

const staleThreshold =
    settings.staleThresholdSeconds


// ==================== GENERATE TEST LOCATION ====================

const createLocation = ageSeconds => {

    return {

        recordedAt: new Date(

            now.getTime() -
            ageSeconds * 1000
        )
    }
}


// ==================== RUN TEST CASE ====================

const test = (
    name,
    location,
    active,
    expectedStatus
) => {

    const result = getTrackingReliability(

        location,

        active,

        now
    )

    assert.equal(

        result.trackingStatus,

        expectedStatus
    )

    assert.equal(

        result.isStale,

        expectedStatus === "stale"
    )

    console.log(`PASS: ${name}`)
}


// ==================== RUN RELIABILITY TESTS ====================

try {

    test(

        "Fresh GPS location",

        createLocation(0),

        true,

        "live"
    )

    test(

        "Live threshold boundary",

        createLocation(liveThreshold),

        true,

        "live"
    )

    test(

        "Delayed GPS location",

        createLocation(liveThreshold + 1),

        true,

        "delayed"
    )

    test(

        "Stale threshold boundary",

        createLocation(staleThreshold),

        true,

        "delayed"
    )

    test(

        "Stale GPS location",

        createLocation(staleThreshold + 1),

        true,

        "stale"
    )

    test(

        "No GPS location",

        null,

        true,

        "no_data"
    )

    test(

        "Inactive trip",

        createLocation(0),

        false,

        "inactive"
    )

    test(

        "Invalid GPS timestamp",

        {
            recordedAt: "invalid"
        },

        true,

        "no_data"
    )


    // Small permitted future timestamp
    // must not produce negative age.

    const futureLocation =
        getTrackingReliability(

            createLocation(-10),

            true,

            now
        )

    assert.equal(
        futureLocation.ageSeconds,
        0
    )

    assert.equal(
        futureLocation.trackingStatus,
        "live"
    )

    console.log(
        "PASS: Future timestamp age handling"
    )

    console.log(
        "\nAll 9 tracking reliability tests passed"
    )

} catch (error) {

    console.error(

        "\nFAIL:",

        error.message
    )

    process.exitCode = 1
}
