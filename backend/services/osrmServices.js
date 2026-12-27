const routingConfig = require("../config/routing")
const createError = require("../utils/createError")

const {
    validateWaypoints,
    formatOSRMCoordinates
} = require("../utils/routingValidationUtils")

const {
    metersToKilometers,
    secondsToMinutes
} = require("../utils/geoDistanceUtils")

// ==================== OSRM REQUEST ====================

const requestOSRM = async url => {

    const controller = new AbortController()

    const timeout = setTimeout(
        () => controller.abort(),
        routingConfig.timeoutMs
    )

    try {

        const response = await fetch(url, {
            method: "GET",
            signal: controller.signal,
            redirect: "error",
            headers: {
                Accept: "application/json"
            }
        })

        if (response.status === 429) {
            throw createError(
                "Routing service rate limit exceeded",
                503
            )
        }

        if (
            response.status >= 500 ||
            response.status === 401 ||
            response.status === 403
        ) {
            throw createError(
                "Routing service temporarily unavailable",
                503
            )
        }

        let data

        try {
            data = await response.json()
        }
        catch (error) {

            if (controller.signal.aborted) {
                throw error
            }

            throw createError(
                "Invalid routing provider response",
                502
            )
        }

        if (
            ["NoRoute", "NoSegment", "NoTable"]
                .includes(data?.code)
        ) {
            throw createError(
                "No drivable route found",
                404
            )
        }

        if (
            !response.ok ||
            data?.code !== "Ok"
        ) {
            throw createError(
                "Routing provider could not calculate route",
                502
            )
        }

        return data
    }
    catch (error) {

        if (error.statusCode) {
            throw error
        }

        if (controller.signal.aborted) {
            throw createError(
                "Routing service request timed out",
                504
            )
        }

        throw createError(
            "Unable to communicate with routing service",
            503
        )
    }
    finally {

        clearTimeout(timeout)
    }
}

// ==================== VALIDATION HELPERS ====================

const isNonNegativeNumber = value => {

    return typeof value === "number" &&
        Number.isFinite(value) &&
        value >= 0
}

const isValidPosition = position => {

    return Array.isArray(position) &&
        position.length === 2 &&
        position.every(Number.isFinite) &&
        position[0] >= -180 &&
        position[0] <= 180 &&
        position[1] >= -90 &&
        position[1] <= 90
}

const isValidProviderWaypoint = waypoint => {

    return Boolean(waypoint) &&
        isValidPosition(waypoint.location) &&
        isNonNegativeNumber(waypoint.distance)
}

// ==================== ROUTE RESPONSE VALIDATION ====================

const validateRouteResponse = (
    data, waypointCount
) => {

    const route = data.routes?.[0]

    if (
        !route ||
        !isNonNegativeNumber(route.distance) ||
        !isNonNegativeNumber(route.duration) ||
        route.geometry?.type !== "LineString" ||
        !Array.isArray(route.geometry.coordinates) ||
        route.geometry.coordinates.length < 2 ||
        !route.geometry.coordinates.every(
            isValidPosition
        )
    ) {
        throw createError(
            "Invalid routing provider response",
            502
        )
    }

    if (
        !Array.isArray(route.legs) ||
        route.legs.length !== waypointCount - 1 ||
        !route.legs.every(leg =>
            Boolean(leg) &&
            isNonNegativeNumber(leg.distance) &&
            isNonNegativeNumber(leg.duration)
        )
    ) {
        throw createError(
            "Invalid route leg information",
            502
        )
    }

    if (
        !Array.isArray(data.waypoints) ||
        data.waypoints.length !== waypointCount ||
        !data.waypoints.every(
            isValidProviderWaypoint
        )
    ) {
        throw createError(
            "Invalid routing waypoint information",
            502
        )
    }

    return route
}

// ==================== FORMAT WAYPOINT ====================

const formatWaypoint = (
    waypoint, requestedLocation, index
) => {

    return {
        index,

        requestedLocation,

        snappedLocation: {
            latitude: waypoint.location[1],
            longitude: waypoint.location[0]
        },

        snapDistanceMeters: waypoint.distance,

        name: typeof waypoint.name === "string"
            ? waypoint.name
            : ""
    }
}

// ==================== FORMAT ROUTE ====================

const formatRoute = (
    data, requestedWaypoints
) => {

    const route = validateRouteResponse(
        data,
        requestedWaypoints.length
    )

    return {

        provider: "osrm",
        profile: routingConfig.profile,

        distanceMeters: route.distance,
        distanceKm: metersToKilometers(
            route.distance
        ),

        durationSeconds: route.duration,
        durationMinutes: secondsToMinutes(
            route.duration
        ),

        geometry: route.geometry,

        waypointCount: requestedWaypoints.length,

        waypoints: data.waypoints.map(
            (waypoint, index) =>
                formatWaypoint(
                    waypoint,
                    requestedWaypoints[index],
                    index
                )
        ),

        legs: route.legs.map((leg, index) => ({

            legNumber: index + 1,

            fromWaypointIndex: index,
            toWaypointIndex: index + 1,

            distanceMeters: leg.distance,

            distanceKm: metersToKilometers(
                leg.distance
            ),

            durationSeconds: leg.duration,

            durationMinutes: secondsToMinutes(
                leg.duration
            )
        })),

        calculatedAt: new Date().toISOString()
    }
}

// ==================== CALCULATE ROAD ROUTE ====================

const calculateRouteService = async waypoints => {

    const validatedWaypoints =
        validateWaypoints(waypoints)

    const coordinates =
        formatOSRMCoordinates(validatedWaypoints)

    const url = new URL(
        `${routingConfig.baseUrl}/route/v1/` +
        `${routingConfig.profile}/${coordinates}`
    )

    url.searchParams.set("overview", "full")
    url.searchParams.set("geometries", "geojson")
    url.searchParams.set("steps", "false")
    url.searchParams.set("alternatives", "false")

    const data = await requestOSRM(url)

    return formatRoute(
        data,
        validatedWaypoints
    )
}

// ==================== MATRIX VALIDATION ====================

const isValidMatrix = (matrix, size) => {

    return Array.isArray(matrix) &&
        matrix.length === size &&
        matrix.every(row =>
            Array.isArray(row) &&
            row.length === size &&
            row.every(value =>
                value === null ||
                isNonNegativeNumber(value)
            )
        )
}

// ==================== CALCULATE DISTANCE MATRIX ====================

const calculateDistanceMatrixService = async (
    waypoints
) => {

    const validatedWaypoints =
        validateWaypoints(waypoints)

    const coordinates =
        formatOSRMCoordinates(validatedWaypoints)

    const url = new URL(
        `${routingConfig.baseUrl}/table/v1/` +
        `${routingConfig.profile}/${coordinates}`
    )

    url.searchParams.set(
        "annotations",
        "distance,duration"
    )

    const data = await requestOSRM(url)

    const size = validatedWaypoints.length

    if (
        !isValidMatrix(data.distances, size) ||
        !isValidMatrix(data.durations, size)
    ) {
        throw createError(
            "Invalid routing distance matrix",
            502
        )
    }

    if (
        !Array.isArray(data.sources) ||
        data.sources.length !== size ||
        !data.sources.every(
            isValidProviderWaypoint
        ) ||
        !Array.isArray(data.destinations) ||
        data.destinations.length !== size ||
        !data.destinations.every(
            isValidProviderWaypoint
        )
    ) {
        throw createError(
            "Invalid routing matrix waypoints",
            502
        )
    }

    const unreachablePairs = []

    for (let from = 0; from < size; from++) {

        for (let to = 0; to < size; to++) {

            const distance =
                data.distances[from][to]

            const duration =
                data.durations[from][to]

            if (
                (distance === null) !==
                (duration === null)
            ) {
                throw createError(
                    "Inconsistent routing matrix response",
                    502
                )
            }

            if (from === to) {

                if (
                    distance !== 0 ||
                    duration !== 0
                ) {
                    throw createError(
                        "Invalid routing matrix diagonal",
                        502
                    )
                }
            }

            if (
                from !== to &&
                distance === null
            ) {
                unreachablePairs.push({
                    fromWaypointIndex: from,
                    toWaypointIndex: to
                })
            }
        }
    }

    return {

        provider: "osrm",
        profile: routingConfig.profile,

        waypointCount: size,

        distancesMeters: data.distances,
        durationsSeconds: data.durations,

        sources: data.sources.map(
            (waypoint, index) =>
                formatWaypoint(
                    waypoint,
                    validatedWaypoints[index],
                    index
                )
        ),

        destinations: data.destinations.map(
            (waypoint, index) =>
                formatWaypoint(
                    waypoint,
                    validatedWaypoints[index],
                    index
                )
        ),

        unreachablePairs,

        allLocationsReachable:
            unreachablePairs.length === 0,

        calculatedAt: new Date().toISOString()
    }
}

module.exports = {
    calculateRouteService,
    calculateDistanceMatrixService
}