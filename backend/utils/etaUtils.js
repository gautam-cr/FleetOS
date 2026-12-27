const createError = require("./createError")

// ==================== CONVERT GEOJSON ====================

const getCoordinateFromPoint = point => {

    if (
        point?.type !== "Point" ||
        !Array.isArray(point.coordinates) ||
        point.coordinates.length !== 2
    ) {
        throw createError(
            "Invalid location coordinates",
            409
        )
    }

    const [longitude, latitude] = point.coordinates

    if (
        !Number.isFinite(latitude) ||
        !Number.isFinite(longitude) ||
        latitude < -90 ||
        latitude > 90 ||
        longitude < -180 ||
        longitude > 180
    ) {
        throw createError(
            "Invalid location coordinates",
            409
        )
    }

    return {
        latitude,
        longitude
    }
}

// ==================== ADD SECONDS ====================

const addSeconds = (date, seconds) => {

    return new Date(
        new Date(date).getTime() +
        seconds * 1000
    )
}

// ==================== CALCULATE DELAY ====================

const calculateDelaySeconds = (
    estimatedTime,
    expectedTime
) => {

    if (!estimatedTime || !expectedTime) {
        return null
    }

    const estimated =
        new Date(estimatedTime).getTime()

    const expected =
        new Date(expectedTime).getTime()

    if (
        !Number.isFinite(estimated) ||
        !Number.isFinite(expected)
    ) {
        return null
    }

    return Math.max(
        0,
        Math.round(
            (estimated - expected) / 1000
        )
    )
}

// ==================== REMAINING WAYPOINTS ====================

const getRemainingWaypoints = (
    route,
    deliveries
) => {

    const deliveryMap = new Map(
        deliveries.map(delivery => [
            String(delivery._id),
            delivery
        ])
    )

    const remainingWaypoints = []

    for (const waypoint of route.waypoints) {

        if (waypoint.waypointType === "start") {
            continue
        }

        if (waypoint.waypointType === "end") {

            remainingWaypoints.push(waypoint)

            continue
        }

        const delivery = deliveryMap.get(
            String(waypoint.deliveryId)
        )

        if (!delivery) {
            throw createError(
                "Route delivery information is inconsistent",
                409
            )
        }

        if (
            ["failed", "cancelled"].includes(
                delivery.status
            )
        ) {
            throw createError(
                "Route requires recalculation",
                409
            )
        }

        if (delivery.status === "delivered") {
            continue
        }

        if (waypoint.waypointType === "pickup") {

            if (delivery.status === "assigned") {

                remainingWaypoints.push(waypoint)
            }

            continue
        }

        if (waypoint.waypointType === "delivery") {

            if (
                [
                    "assigned",
                    "in_transit",
                    "arrived"
                ].includes(delivery.status)
            ) {

                remainingWaypoints.push(waypoint)
            }
        }
    }

    return remainingWaypoints
}

// ==================== FORMAT STOP ESTIMATES ====================

const formatStopEstimates = (
    waypoints,
    stopEstimates,
    deliveries,
    baseTime
) => {

    const deliveryMap = new Map(
        deliveries.map(delivery => [
            String(delivery._id),
            delivery
        ])
    )

    return waypoints.map((waypoint, index) => {

        // Index zero represents the route origin.

        const estimate = stopEstimates[index + 1]

        if (!estimate) {

            throw createError(
                "Missing waypoint ETA information",
                502
            )
        }

        const estimatedArrivalAt = addSeconds(
            baseTime,
            estimate.estimatedArrivalOffsetSeconds
        )

        const estimatedDepartureAt = addSeconds(
            baseTime,
            estimate.estimatedDepartureOffsetSeconds
        )

        const delivery = waypoint.deliveryId
            ? deliveryMap.get(
                String(waypoint.deliveryId)
            )
            : null

        const expectedArrivalAt =
            waypoint.waypointType === "pickup"
                ? delivery?.scheduledPickupAt || null
                : null

        const expectedCompletionAt =
            waypoint.waypointType === "delivery"
                ? delivery?.expectedDeliveryAt || null
                : null

        const delaySeconds =
            waypoint.waypointType === "pickup"
                ? calculateDelaySeconds(
                    estimatedArrivalAt,
                    expectedArrivalAt
                )
                : calculateDelaySeconds(
                    estimatedDepartureAt,
                    expectedCompletionAt
                )

        return {

            sequence: waypoint.sequence,

            waypointType: waypoint.waypointType,

            deliveryId: waypoint.deliveryId || null,

            trackingNumber:
                delivery?.trackingNumber || null,

            deliveryStatus:
                delivery?.status || null,

            location: getCoordinateFromPoint(
                waypoint.requestedLocation
            ),

            estimatedArrivalAt,

            estimatedDepartureAt,

            expectedArrivalAt,

            expectedCompletionAt,

            estimatedServiceSeconds:
                waypoint.estimatedServiceSeconds,

            delaySeconds,

            delayMinutes:
                delaySeconds === null
                    ? null
                    : Math.round(
                        delaySeconds / 60 * 100
                    ) / 100,

            isDelayed:
                delaySeconds === null
                    ? null
                    : delaySeconds > 0
        }
    })
}

module.exports = {

    getCoordinateFromPoint,

    addSeconds,

    calculateDelaySeconds,

    getRemainingWaypoints,

    formatStopEstimates
}