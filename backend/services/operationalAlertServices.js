const mongoose = require("mongoose")

const Alert = require("../models/alertModel")
const Company = require("../models/companyModel")
const Trip = require("../models/tripModel")
const TripRoute = require("../models/tripRouteModel")
const RouteEvent = require("../models/routeEventModel")
const Notification = require("../models/notificationModel")

const createError = require("../utils/createError")

const {
    createNotificationsService
} = require("./notificationServices")


// ==================== CONFIGURATION ====================

const ACTIVE_STATUSES = [
    "open",
    "acknowledged"
]

const ROUTE_EVENT_TYPES = [
    "route_deviation",
    "route_recovered"
]

const PROCESSED_ROUTE_OUTCOMES = [
    "alert_opened",
    "alert_refreshed",
    "alert_resolved",
    "no_open_alert"
]

const POLL_INTERVAL_MS = 2000

let running = false

let worker = null

const sleep = ms => new Promise(
    resolve => setTimeout(resolve, ms)
)


// ==================== ROLLOUT CUTOFF ====================

const getRolloutStart = () => {

    const value = process.env.OPERATIONAL_ALERTS_START_AT

    const date = new Date(value)

    if (
        !value ||
        !Number.isFinite(date.getTime()) ||
        date.getTime() > Date.now()
    ) {

        throw new Error(
            "Valid OPERATIONAL_ALERTS_START_AT is required"
        )
    }

    return date
}


// ==================== COMPLETE EVENT PROCESSING ====================

const completeEvent = async (
    event,
    outcome,
    alertId,
    session
) => {

    await RouteEvent.updateOne(

        {

            _id: event._id

        },

        {

            $set: {

                operationalOutcome: outcome,

                operationalAlertId: alertId || null

            }

        },

        {

            session,

            runValidators: true

        }
    )

    return {

        alreadyProcessed: false,

        eventId: event._id,

        outcome,

        alertId: alertId || null

    }
}


// ==================== CREATE MANAGEMENT NOTIFICATION ====================

const notifyManagement = async (
    event,
    alertId,
    session
) => {

    return createNotificationsService({

        companyId: event.companyId,

        type: event.eventType,

        resourceId: event.tripId,

        eventId: String(event._id),

        alertId: alertId || null

    }, {

        session

    })
}


// ==================== OUT-OF-ORDER EVENT PROTECTION ====================

const hasNewerProcessedEvent = async (
    event,
    session
) => {

    return RouteEvent.exists({

        companyId: event.companyId,

        tripId: event.tripId,

        routeVersion: event.routeVersion,

        eventType: {
            $in: ROUTE_EVENT_TYPES
        },

        operationalOutcome: {
            $in: PROCESSED_ROUTE_OUTCOMES
        },

        $or: [

            {

                recordedAt: {
                    $gt: event.recordedAt
                }

            },

            {

                recordedAt: event.recordedAt,

                _id: {
                    $gt: event._id
                }

            }

        ]

    }).session(session)
}


// ==================== ROUTE DEVIATION ALERT ====================

const handleDeviation = async (
    event,
    trip,
    session
) => {

    const deduplicationKey =

        `route_deviation:trip:${trip._id}:v${event.routeVersion}`

    let alert = await Alert.findOne({

        companyId: event.companyId,

        deduplicationKey,

        status: {
            $in: ACTIVE_STATUSES
        }

    }).session(session)


    // Update existing active alert.

    if (alert) {

        alert.triggerCount += 1

        alert.lastTriggeredAt = event.recordedAt

        alert.metadata = {

            ...alert.metadata,

            routeVersion: event.routeVersion,

            lastRouteEventId: String(event._id),

            distanceMeters:

                event.payload?.distanceMeters ?? null

        }

        await alert.save({ session })

        return completeEvent(

            event,

            "alert_refreshed",

            alert._id,

            session

        )
    }


    // Open new operational alert.

    alert = new Alert({

        companyId: event.companyId,

        type: "route_deviation",

        title: "Route deviation detected",

        message:

            `Vehicle assigned to ${trip.tripNumber} has deviated from its planned route.`,

        severity: "high",

        status: "open",

        resourceType: "trip",

        resourceId: trip._id,

        deduplicationKey,

        sourceEventId: event._id,

        firstTriggeredAt: event.recordedAt,

        lastTriggeredAt: event.recordedAt,

        triggerCount: 1,

        metadata: {

            routeVersion: event.routeVersion,

            driverId: String(event.driverId),

            vehicleId: String(event.vehicleId),

            distanceMeters:

                event.payload?.distanceMeters ?? null,

            lastRouteEventId: String(event._id)

        }

    })

    await alert.save({ session })


    // Store personal notifications for management.

    await notifyManagement(

        event,

        alert._id,

        session

    )


    // Mark routing event as processed.

    return completeEvent(

        event,

        "alert_opened",

        alert._id,

        session

    )
}


// ==================== ROUTE RECOVERY ====================

const handleRecovery = async (
    event,
    trip,
    session
) => {

    const deduplicationKey =

        `route_deviation:trip:${trip._id}:v${event.routeVersion}`

    const alert = await Alert.findOne({

        companyId: event.companyId,

        deduplicationKey,

        status: {
            $in: ACTIVE_STATUSES
        }

    }).session(session)

    if (!alert) {

        return completeEvent(

            event,

            "no_open_alert",

            null,

            session

        )
    }


    // Automatic resolution.

    alert.status = "resolved"

    alert.resolvedAt = new Date()

    alert.resolvedBy = null

    alert.resolutionReason =

        "Vehicle returned to its planned route"

    alert.metadata = {

        ...alert.metadata,

        recoveryEventId: String(event._id),

        recoveredAt: event.recordedAt

    }

    await alert.save({ session })


    // Generate recovery notification.

    await notifyManagement(

        event,

        alert._id,

        session

    )

    return completeEvent(

        event,

        "alert_resolved",

        alert._id,

        session

    )
}


// ==================== GEOFENCE NOTIFICATIONS ====================

const handleGeofence = async (
    event,
    session
) => {

    await notifyManagement(

        event,

        null,

        session

    )

    return completeEvent(

        event,

        "notification_created",

        null,

        session

    )
}


// ==================== PROCESS ROUTE EVENT ====================

const processRouteEventService = async eventId => {

    if (!mongoose.isObjectIdOrHexString(eventId)) {

        throw createError(

            "Invalid route event ID",

            400

        )
    }

    const rolloutStart = getRolloutStart()

    const session = await mongoose.startSession()

    try {

        return await session.withTransaction(async () => {


            // Claim the unprocessed event.

            const event = await RouteEvent.findOneAndUpdate(

                {

                    _id: eventId,

                    operationalProcessedAt: null,

                    createdAt: {
                        $gte: rolloutStart
                    }

                },

                {

                    $set: {

                        operationalProcessedAt: new Date()

                    }

                },

                {

                    session,

                    returnDocument: "after"

                }

            )


            // Prevent duplicate processing.

            if (!event) {

                const existing = await RouteEvent.findById(

                    eventId

                ).session(session).lean()

                if (!existing) {

                    throw createError(

                        "Route event not found",

                        404

                    )
                }

                return {

                    alreadyProcessed:

                        Boolean(existing.operationalProcessedAt),

                    outcome:

                        existing.operationalOutcome ||

                        "outside_rollout",

                    alertId:

                        existing.operationalAlertId || null

                }
            }


            // Verify active company.

            const company = await Company.exists({

                _id: event.companyId,

                isActive: true

            }).session(session)

            if (!company) {

                return completeEvent(

                    event,

                    "ignored_inactive_company",

                    null,

                    session

                )
            }


            // Verify active trip and assigned resources.

            const trip = await Trip.findOne({

                _id: event.tripId,

                companyId: event.companyId,

                driverId: event.driverId,

                vehicleId: event.vehicleId,

                status: "in_progress",

                isActive: true

            }).session(session).lean()

            if (

                !trip ||

                !trip.startedAt ||

                event.recordedAt < trip.startedAt

            ) {

                return completeEvent(

                    event,

                    "ignored_inactive_trip",

                    null,

                    session

                )
            }


            // Verify current route version.

            const currentRoute = await TripRoute.exists({

                companyId: event.companyId,

                tripId: event.tripId,

                isCurrent: true,

                version: event.routeVersion

            }).session(session)

            if (!currentRoute) {

                return completeEvent(

                    event,

                    "ignored_route_version",

                    null,

                    session

                )
            }


            // Reject obsolete routing transitions.

            if (

                ROUTE_EVENT_TYPES.includes(event.eventType) &&

                await hasNewerProcessedEvent(event, session)

            ) {

                return completeEvent(

                    event,

                    "ignored_out_of_order",

                    null,

                    session

                )
            }


            // Process the appropriate event.

            switch (event.eventType) {

                case "route_deviation":

                    return handleDeviation(

                        event,

                        trip,

                        session

                    )

                case "route_recovered":

                    return handleRecovery(

                        event,

                        trip,

                        session

                    )

                case "geofence_entered":

                case "geofence_exited":

                    return handleGeofence(

                        event,

                        session

                    )

                default:

                    throw createError(

                        "Unsupported operational event",

                        400

                    )
            }

        }, {

            readConcern: {

                level: "snapshot"

            },

            writeConcern: {

                w: "majority"

            },

            readPreference: "primary"

        })

    } finally {

        await session.endSession()

    }
}


// ==================== BACKGROUND PROCESSING ====================

const runWorker = async rolloutStart => {

    while (running) {

        try {

            const pendingEvents = await RouteEvent.find({

                operationalProcessedAt: null,

                createdAt: {
                    $gte: rolloutStart
                }

            }).select("_id").sort({

                createdAt: 1,

                _id: 1

            }).limit(25).lean()

            for (const event of pendingEvents) {

                if (!running) {

                    break

                }

                await processRouteEventService(

                    event._id

                )
            }

        } catch (error) {

            console.error(

                "Operational alert processing failed:",

                error.message

            )
        }

        if (running) {

            await sleep(POLL_INTERVAL_MS)

        }
    }
}


// ==================== START WORKER ====================

const startOperationalAlertWorker = async () => {

    if (worker) {

        return

    }

    if (mongoose.connection.readyState !== 1) {

        throw new Error(

            "MongoDB must be connected before starting operational alert worker"

        )
    }

    const rolloutStart = getRolloutStart()

    await RouteEvent.createIndexes()

    await Alert.createIndexes()

    await Notification.createIndexes()

    running = true

    console.log(

        "Operational alert worker running"

    )

    worker = runWorker(rolloutStart)

        .catch(error => {

            console.error(

                "Operational alert worker stopped:",

                error.message

            )

        })

        .finally(() => {

            running = false

            worker = null

        })
}


// ==================== STOP WORKER ====================

const stopOperationalAlertWorker = async () => {

    running = false

    if (worker) {

        await worker

    }
}


module.exports = {

    processRouteEventService,

    startOperationalAlertWorker,

    stopOperationalAlertWorker

}