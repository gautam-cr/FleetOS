const RouteEvent = require("../models/routeEventModel")
const GPSLocation = require("../models/gpsLocationModel")
const Trip = require("../models/tripModel")
const Company = require("../models/companyModel")
const User = require("../models/userModel")

const { getIO } = require("../config/socket")

const {
    calculateTripETAService
} = require("./etaServices")

const {
    getTripGeofencesService
} = require("./geofenceServices")

const {
    getRouteDeviationService
} = require("./routeDeviationServices")


// ==================== CONFIGURATION ====================

const MAX_GPS_AGE_MS = 30 * 1000

const ETA_INTERVAL_MS = 60 * 1000

const MANAGEMENT_ROLES = [
    "company_admin",
    "dispatcher"
]

const etaAttempts = new Map()

const transitionQueues = new Map()

const SOCKET_EVENTS = {
    geofence_entered: "geofence:entered",
    geofence_exited: "geofence:exited",
    route_deviation: "route:deviation",
    route_recovered: "route:recovered"
}


// ==================== HELPERS ====================

const sameId = (first, second) => {

    return first != null &&
        second != null &&
        String(first) === String(second)
}


const getTrackingKey = (gps) => {

    return `${gps.companyId}:${gps.tripId}`
}


const isFreshGPS = (gps) => {

    const recordedAt = new Date(
        gps.recordedAt
    ).getTime()

    const age = Date.now() - recordedAt

    return Number.isFinite(recordedAt) &&
        age >= -30000 &&
        age <= MAX_GPS_AGE_MS
}


// ==================== ACTIVE TRIP VALIDATION ====================

const getCurrentTrip = async (gps) => {

    if (!isFreshGPS(gps)) {
        return null
    }

    const trip = await Trip.findOne({

        _id: gps.tripId,
        companyId: gps.companyId,
        driverId: gps.driverId,
        vehicleId: gps.vehicleId,
        status: "in_progress",
        isActive: true

    }).select(
        "_id companyId tripNumber driverId vehicleId startedAt"
    ).lean()

    if (!trip || !trip.startedAt) {
        return null
    }

    const latestGPS = await GPSLocation.findOne({

        companyId: gps.companyId,
        tripId: gps.tripId,
        driverId: gps.driverId,
        vehicleId: gps.vehicleId,

        recordedAt: {
            $gte: trip.startedAt
        }

    }).sort({

        recordedAt: -1,
        _id: -1

    }).select("_id recordedAt").lean()

    if (
        !latestGPS ||
        !sameId(latestGPS._id, gps._id) ||
        !isFreshGPS(latestGPS)
    ) {
        return null
    }

    return trip
}


// ==================== SECURE SOCKET BROADCASTING ====================

const broadcastManagementEvent = async (
    companyId,
    eventName,
    payload
) => {

    const io = getIO()

    const room = `company:${companyId}:management`

    const activeCompany = await Company.exists({
        _id: companyId,
        isActive: true
    })

    if (!activeCompany) {
        return 0
    }

    const sockets = await io.in(room).fetchSockets()

    let recipients = 0

    for (const socket of sockets) {

        const localSocket = io.sockets.sockets.get(
            socket.id
        )

        if (
            !localSocket ||
            !localSocket.connected ||
            !localSocket.rooms.has(room)
        ) {
            continue
        }

        const identity = localSocket.data.user

        if (!identity) {
            continue
        }

        const expiresAt = Number(identity.expiresAt)

        if (
            !Number.isFinite(expiresAt) ||
            expiresAt <= Date.now()
        ) {

            localSocket.disconnect(true)
            continue
        }

        if (
            !sameId(identity.companyId, companyId) ||
            !MANAGEMENT_ROLES.includes(identity.role)
        ) {
            continue
        }

        const currentUser = await User.findOne({

            _id: identity.userId,
            companyId: companyId,
            role: identity.role,
            isActive: true

        }).select("_id role companyId").lean()

        if (!currentUser) {

            localSocket.disconnect(true)
            continue
        }

        // Final connected socket and token validation

        if (
            !localSocket.connected ||
            !localSocket.rooms.has(room) ||
            expiresAt <= Date.now()
        ) {
            continue
        }

        localSocket.emit(eventName, payload)

        recipients++
    }

    return recipients
}


// ==================== STORE TRANSITION EVENT ====================

const storeTransitionEvent = async (
    gps,
    result,
    transition,
    eventType,
    subject
) => {

    if (
        !transition ||
        !sameId(transition.gpsLocationId, gps._id)
    ) {
        return
    }

    const routeVersion = Number(result.routeVersion)

    if (
        !Number.isInteger(routeVersion) ||
        routeVersion < 1
    ) {
        return
    }

    const trip = await getCurrentTrip(gps)

    if (!trip) {
        return
    }

    const eventKey = [

        routeVersion,
        eventType,
        subject,
        String(gps._id)

    ].join(":")

    const payload = {

        geofenceId: transition.geofenceId || null,

        deliveryId: transition.deliveryId || null,

        geofenceType: transition.geofenceType || null,

        previousState: transition.previousState || null,

        currentState: transition.currentState || null,

        distanceMeters:
            transition.distanceMeters ??
            result.distanceFromRouteMeters ??
            null

    }

    let event

    try {

        // Ensure the model indexes are initialized.

        await RouteEvent.init()

        event = await RouteEvent.create({

            companyId: gps.companyId,
            tripId: gps.tripId,
            driverId: gps.driverId,
            vehicleId: gps.vehicleId,
            gpsLocationId: gps._id,

            routeVersion,
            eventType,
            eventKey,
            payload,

            recordedAt: gps.recordedAt

        })

    } catch (error) {

        // Event was already stored.

        if (
            error.code === 11000 &&
            error.keyPattern?.eventKey
        ) {
            return
        }

        throw error
    }

    // Do not broadcast a transition for a closed trip
    // or an outdated GPS position.

    if (!await getCurrentTrip(gps)) {
        return
    }

    await broadcastManagementEvent(

        String(gps.companyId),

        SOCKET_EVENTS[eventType],

        {
            eventId: String(event._id),

            companyId: String(gps.companyId),

            tripId: String(gps.tripId),

            tripNumber: trip.tripNumber,

            driverId: String(gps.driverId),

            vehicleId: String(gps.vehicleId),

            gpsLocationId: String(gps._id),

            routeVersion,

            eventType,

            ...payload,

            recordedAt: gps.recordedAt,

            emittedAt: new Date()

        }
    )
}


// ==================== GEOFENCE EVENTS ====================

const processGeofenceEvents = async (gps) => {

    const result = await getTripGeofencesService(

        gps.companyId,
        gps.tripId

    )

    if (
        !sameId(
            result.latestGPS?.gpsLocationId,
            gps._id
        )
    ) {
        return
    }

    const transitions = result.transitions || []

    for (const transition of transitions) {

        const eventTypes = {

            entered: "geofence_entered",

            exited: "geofence_exited"

        }

        const eventType = eventTypes[
            transition.eventType
        ]

        if (
            !eventType ||
            !transition.geofenceId
        ) {
            continue
        }

        await storeTransitionEvent(

            gps,
            result,
            transition,
            eventType,
            transition.geofenceId

        )
    }
}


// ==================== ROUTE DEVIATION EVENTS ====================

const processDeviationEvents = async (gps) => {

    const result = await getRouteDeviationService(

        gps.companyId,
        gps.tripId

    )

    if (
        !result.detectionAvailable ||
        !result.transitionDetected ||
        !result.transition
    ) {
        return
    }

    if (
        !sameId(
            result.latestGPS?.gpsLocationId,
            gps._id
        )
    ) {
        return
    }

    const eventType = result.transition.eventType

    if (
        ![
            "route_deviation",
            "route_recovered"
        ].includes(eventType)
    ) {
        return
    }

    await storeTransitionEvent(

        gps,
        result,
        result.transition,
        eventType,
        "route"

    )
}


// ==================== DYNAMIC ETA EVENT ====================

const processETAEvent = async (gps) => {

    const key = getTrackingKey(gps)

    if (!isFreshGPS(gps)) {
        return
    }

    // Prevent frequent OSRM requests and overlapping
    // ETA calculations for the same trip.

    if (etaAttempts.has(key)) {
        return
    }

    const attempt = {
        startedAt: Date.now()
    }

    etaAttempts.set(key, attempt)

    try {

        const trip = await getCurrentTrip(gps)

        if (!trip) {
            return
        }

        const result = await calculateTripETAService(

            gps.companyId,
            gps.tripId

        )

        if (!result.etaAvailable) {
            return
        }

        if (result.gpsRecordedAt) {

            const calculatedGPS = new Date(
                result.gpsRecordedAt
            ).getTime()

            const submittedGPS = new Date(
                gps.recordedAt
            ).getTime()

            if (calculatedGPS !== submittedGPS) {
                return
            }
        }

        // Suppress outdated ETA calculations if the
        // vehicle has submitted another position.

        if (!await getCurrentTrip(gps)) {
            return
        }

        await broadcastManagementEvent(

            String(gps.companyId),

            "route:eta-updated",

            {
                companyId: String(gps.companyId),

                tripId: String(gps.tripId),

                tripNumber: trip.tripNumber,

                driverId: String(gps.driverId),

                vehicleId: String(gps.vehicleId),

                gpsLocationId: String(gps._id),

                routeVersion: result.routeVersion,

                eta: result,

                recordedAt: gps.recordedAt,

                emittedAt: new Date()

            }
        )

    } finally {

        const remainingInterval = Math.max(

            0,

            ETA_INTERVAL_MS -
            (Date.now() - attempt.startedAt)

        )

        const timer = setTimeout(() => {

            if (etaAttempts.get(key) === attempt) {

                etaAttempts.delete(key)

            }

        }, remainingInterval)

        timer.unref()
    }
}


// ==================== TRANSITION PROCESSING QUEUE ====================

const queueTransitionProcessing = (gps) => {

    const key = getTrackingKey(gps)

    const existingQueue = transitionQueues.get(key)

    if (existingQueue) {

        // Keep the newest pending position.

        const pending = existingQueue.pending

        if (
            !pending ||
            new Date(gps.recordedAt) >=
            new Date(pending.recordedAt)
        ) {

            existingQueue.pending = gps

        }

        return
    }

    const queue = {
        pending: gps
    }

    transitionQueues.set(key, queue)

    const run = async () => {

        try {

            while (queue.pending) {

                const currentGPS = queue.pending

                queue.pending = null

                if (!await getCurrentTrip(currentGPS)) {
                    continue
                }

                const results = await Promise.allSettled([

                    processGeofenceEvents(currentGPS),

                    processDeviationEvents(currentGPS)

                ])

                for (const result of results) {

                    if (result.status === "rejected") {

                        console.error(

                            "Route transition processing failed:",

                            result.reason?.message

                        )
                    }
                }
            }

        } finally {

            transitionQueues.delete(key)

        }
    }

    run().catch(error => {

        console.error(

            "Route processing queue failed:",

            error.message

        )
    })
}


// ==================== MAIN GPS ROUTING PROCESSOR ====================

const processRoutingGPSService = async (gps) => {

    if (
        !gps ||
        !gps._id ||
        !gps.companyId ||
        !gps.tripId ||
        !isFreshGPS(gps)
    ) {
        return
    }

    queueTransitionProcessing(gps)

    // ETA processing runs independently so slow
    // OSRM requests cannot block geofence detection.

    processETAEvent(gps).catch(error => {

        console.error(

            "Real-time ETA calculation failed:",

            error.message

        )
    })
}


module.exports = {

    processRoutingGPSService

}