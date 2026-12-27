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

    pickupRadiusMeters: getPositiveInteger(
        "GEOFENCE_PICKUP_RADIUS_METERS",
        150,
        5000
    ),

    deliveryRadiusMeters: getPositiveInteger(
        "GEOFENCE_DELIVERY_RADIUS_METERS",
        150,
        5000
    ),

    exitBufferMeters: getPositiveInteger(
        "GEOFENCE_EXIT_BUFFER_METERS",
        50,
        1000
    ),

    maxAccuracyMeters: getPositiveInteger(
        "GEOFENCE_MAX_ACCURACY_METERS",
        50,
        1000
    ),

    maxGPSAgeSeconds: getPositiveInteger(
        "GEOFENCE_MAX_GPS_AGE_SECONDS",
        30,
        300
    ),

    historyLimit: 100,

    maxObservationGapSeconds: 120
}

if (
    config.maxAccuracyMeters >=
    Math.min(
        config.pickupRadiusMeters,
        config.deliveryRadiusMeters
    )
) {

    throw new Error(
        "Geofence accuracy limit must be smaller than geofence radius"
    )
}

module.exports = Object.freeze(config)