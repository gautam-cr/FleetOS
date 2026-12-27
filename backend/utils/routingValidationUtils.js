const createError = require("./createError")
const routingConfig = require("../config/routing")

const validateCoordinate = (coordinate) => {

    if (
        !coordinate ||
        typeof coordinate !== "object" ||
        Array.isArray(coordinate)
    ) {
        throw createError("Invalid coordinate", 400)
    }

    const allowedFields = [
        "latitude",
        "longitude"
    ]

    const invalidFields = Object.keys(
        coordinate
    ).filter(
        field => !allowedFields.includes(field)
    )

    if (invalidFields.length > 0) {
        throw createError(
            "Invalid coordinate fields: " +
            invalidFields.join(", "),
            400
        )
    }

    const {
        latitude,
        longitude
    } = coordinate

    if (
        typeof latitude !== "number" ||
        !Number.isFinite(latitude) ||
        latitude < -90 ||
        latitude > 90
    ) {
        throw createError("Invalid latitude", 400)
    }

    if (
        typeof longitude !== "number" ||
        !Number.isFinite(longitude) ||
        longitude < -180 ||
        longitude > 180
    ) {
        throw createError("Invalid longitude", 400)
    }

    return {
        latitude,
        longitude
    }
}

const validateWaypoints = (waypoints) => {

    if (
        !Array.isArray(waypoints) ||
        waypoints.length < 2
    ) {
        throw createError(
            "At least two waypoints are required",
            400
        )
    }

    if (
        waypoints.length >
        routingConfig.maxWaypoints
    ) {
        throw createError(
            `Maximum ${routingConfig.maxWaypoints} waypoints allowed`,
            400
        )
    }

    return waypoints.map(validateCoordinate)
}

const formatOSRMCoordinates = (waypoints) => {

    const validatedWaypoints =
        validateWaypoints(waypoints)

    return validatedWaypoints.map(
        coordinate =>
            `${coordinate.longitude},${coordinate.latitude}`
    ).join(";")
}

module.exports = {
    validateCoordinate,
    validateWaypoints,
    formatOSRMCoordinates
}