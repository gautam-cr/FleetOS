const getPositiveInteger = (
    name, fallback, max
) => {

    const value = process.env[name]

    if (value === undefined) {
        return fallback
    }

    if (!/^[1-9]\d*$/.test(value)) {
        throw new Error(
            `Invalid ${name} configuration`
        )
    }

    const number = Number(value)

    if (
        !Number.isSafeInteger(number) ||
        number > max
    ) {
        throw new Error(
            `Invalid ${name} configuration`
        )
    }

    return number
}

const config = {

    onRouteThresholdMeters:
        getPositiveInteger(
            "ROUTE_ON_THRESHOLD_METERS",
            100,
            5000
        ),

    offRouteThresholdMeters:
        getPositiveInteger(
            "ROUTE_OFF_THRESHOLD_METERS",
            200,
            10000
        ),

    confirmationReadings:
        getPositiveInteger(
            "ROUTE_DEVIATION_CONFIRMATION_READINGS",
            3,
            10
        ),

    maxAccuracyMeters:
        getPositiveInteger(
            "ROUTE_DEVIATION_MAX_ACCURACY_METERS",
            50,
            1000
        ),

    maxGPSAgeSeconds:
        getPositiveInteger(
            "ROUTE_DEVIATION_MAX_GPS_AGE_SECONDS",
            30,
            300
        ),

    maxObservationGapSeconds:
        getPositiveInteger(
            "ROUTE_DEVIATION_MAX_GAP_SECONDS",
            60,
            300
        ),

    historyLimit: 50
}

if (
    config.onRouteThresholdMeters >=
    config.offRouteThresholdMeters
) {
    throw new Error(
        "Off-route threshold must exceed on-route threshold"
    )
}

if (
    config.maxAccuracyMeters >=
    config.onRouteThresholdMeters
) {
    throw new Error(
        "GPS accuracy limit must be smaller than on-route threshold"
    )
}

if (config.confirmationReadings < 2) {
    throw new Error(
        "At least two confirmation readings are required"
    )
}

module.exports = Object.freeze(config)