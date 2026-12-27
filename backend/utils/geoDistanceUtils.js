const {
    validateCoordinate
} = require("./routingValidationUtils")

const EARTH_RADIUS_METERS = 6371008.8

const toRadians = degrees => {

    return degrees * Math.PI / 180
}

// ==================== HAVERSINE DISTANCE ====================

const calculateHaversineDistance = (
    origin, destination
) => {

    const start = validateCoordinate(origin)
    const end = validateCoordinate(destination)

    const lat1 = toRadians(start.latitude)
    const lat2 = toRadians(end.latitude)

    const deltaLat = toRadians(
        end.latitude - start.latitude
    )

    const deltaLon = toRadians(
        end.longitude - start.longitude
    )

    const a =
        Math.sin(deltaLat / 2) ** 2 +
        Math.cos(lat1) *
        Math.cos(lat2) *
        Math.sin(deltaLon / 2) ** 2

    const safeA = Math.min(
        1,
        Math.max(0, a)
    )

    const c = 2 * Math.atan2(
        Math.sqrt(safeA),
        Math.sqrt(1 - safeA)
    )

    return EARTH_RADIUS_METERS * c
}

// ==================== UNIT CONVERSION ====================

const roundNumber = (value, decimals = 2) => {

    return Number(value.toFixed(decimals))
}

const metersToKilometers = meters => {

    return roundNumber(meters / 1000)
}

const secondsToMinutes = seconds => {

    return roundNumber(seconds / 60)
}

module.exports = {
    calculateHaversineDistance,
    roundNumber,
    metersToKilometers,
    secondsToMinutes
}