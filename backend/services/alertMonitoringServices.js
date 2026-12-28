const mongoose = require("mongoose")

const Alert = require("../models/alertModel")
const Company = require("../models/companyModel")
const Trip = require("../models/tripModel")
const Delivery = require("../models/deliveryModel")
const GPSLocation = require("../models/gpsLocationModel")
const TripRoute = require("../models/tripRouteModel")
const Driver = require("../models/driverModel")
const Vehicle = require("../models/vehicleModel")
const User = require("../models/userModel")

const {
    createNotificationsService
} = require("./notificationServices")

const {
    scanCompanyExpiryAlertsService
} = require("./expiryAlertServices")


// ==================== CONSTANTS ====================

const ACTIVE_ALERT_STATUSES = [
    "open",
    "acknowledged"
]

const PENDING_DELIVERY_STATUSES = [
    "created",
    "assigned",
    "in_transit",
    "arrived"
]

const EXPIRY_ALERT_TYPES = [
    "license_expiring",
    "license_expired",
    "vehicle_document_expiring",
    "vehicle_document_expired"
]

const GPS_STALE_SECONDS = 120

const GPS_RECOVERY_SECONDS = 30


// ==================== TRANSACTION HELPER ====================

const runTransaction = async (options, callback) => {

    if (options.session) {

        return await callback(options.session)
    }

    const session = await mongoose.startSession()

    try {

        return await session.withTransaction(

            () => callback(session),

            {
                readPreference: "primary",

                readConcern: {
                    level: "snapshot"
                },

                writeConcern: {
                    w: "majority"
                }
            }
        )

    } finally {

        await session.endSession()
    }
}


// ==================== ACTIVE COMPANY ====================

const isCompanyActive = async (companyId, session) => {

    return Boolean(

        await Company.exists({

            _id: companyId,

            isActive: true

        }).session(session)
    )
}


// ==================== CREATE ALERT ====================

const openAlert = async (
    data,
    session,
    permanentDeduplication = false
) => {

    const filter = {

        companyId: data.companyId,

        deduplicationKey: data.deduplicationKey
    }

    if (!permanentDeduplication) {

        filter.status = {
            $in: ACTIVE_ALERT_STATUSES
        }
    }

    const existingAlert = await Alert.findOne(filter)
        .session(session)

    if (existingAlert) {

        return {

            action: "existing",

            alert: existingAlert
        }
    }

    const [alert] = await Alert.create([{

        ...data,

        status: "open"

    }], { session })

    await createNotificationsService({

        companyId: alert.companyId,

        type: alert.type,

        resourceId: alert.resourceId,

        alertId: alert._id,

        eventId: `monitor:${alert._id}:opened`

    }, { session })

    return {

        action: "opened",

        alert
    }
}


// ==================== RESOLVE ALERT ====================

const closeAlert = async (
    alert,
    reason,
    session
) => {

    if (!alert || alert.status === "resolved") {

        return false
    }

    alert.status = "resolved"

    alert.resolvedAt = new Date()

    alert.resolvedBy = null

    alert.resolutionReason = reason

    await alert.save({ session })

    return true
}


const findActiveAlert = async (
    companyId,
    deduplicationKey,
    session
) => {

    return await Alert.findOne({

        companyId,

        deduplicationKey,

        status: {
            $in: ACTIVE_ALERT_STATUSES
        }

    }).session(session)
}


// ==================== FAILURE MONITORING ====================

const monitorFailure = async (
    resource,
    resourceType,
    failureSince,
    asOf,
    session
) => {

    if (
        !resource ||
        resource.status !== "failed" ||
        !resource.failedAt ||
        resource.failedAt < failureSince ||
        resource.failedAt > asOf
    ) {

        return "not_applicable"
    }

    const type = `${resourceType}_failed`

    const resourceNumber = resourceType === "trip"
        ? resource.tripNumber
        : resource.trackingNumber

    const result = await openAlert({

        companyId: resource.companyId,

        type,

        title: resourceType === "trip"
            ? "Trip failed"
            : "Delivery failed",

        message: `${resourceNumber} has failed.`,

        severity: "high",

        resourceType,

        resourceId: resource._id,

        deduplicationKey:
            `monitor:${type}:${resource._id}:${resource.failedAt.getTime()}`,

        metadata: {

            failedAt: resource.failedAt,

            failureReason: resource.failureReason || ""
        }

    }, session, true)

    return result.action
}


// ==================== GPS MONITORING ====================

const monitorTripGPS = async (
    companyId,
    tripId,
    trip,
    asOf,
    session
) => {

    const key = `monitor:gps_stale:trip:${tripId}`

    const existingAlert = await findActiveAlert(
        companyId, key, session
    )

    if (
        !trip ||
        trip.status !== "in_progress" ||
        !trip.isActive
    ) {

        const closed = await closeAlert(

            existingAlert,

            "Trip is no longer in progress",

            session
        )

        return closed ? "resolved" : "not_applicable"
    }

    if (!trip.startedAt || trip.startedAt > asOf) {

        return "not_applicable"
    }

    const latestGPS = await GPSLocation.findOne({

        companyId,

        tripId: trip._id,

        driverId: trip.driverId,

        vehicleId: trip.vehicleId,

        recordedAt: {

            $gte: trip.startedAt,

            $lte: asOf
        }

    })

        .sort({
            recordedAt: -1,
            _id: -1
        })

        .select("recordedAt")

        .session(session)

        .lean()

    const referenceTime = latestGPS
        ? latestGPS.recordedAt
        : trip.startedAt

    const ageSeconds =
        (asOf.getTime() - referenceTime.getTime()) / 1000

    if (ageSeconds >= GPS_STALE_SECONDS) {

        const result = await openAlert({

            companyId,

            type: "gps_stale",

            title: "GPS tracking unavailable",

            message:
                `GPS updates are unavailable for trip ${trip.tripNumber}.`,

            severity: "high",

            resourceType: "trip",

            resourceId: trip._id,

            deduplicationKey: key,

            metadata: {

                vehicleId: trip.vehicleId,

                driverId: trip.driverId,

                lastGPSAt: latestGPS
                    ? latestGPS.recordedAt
                    : null,

                thresholdSeconds: GPS_STALE_SECONDS
            }

        }, session)

        return result.action
    }

    if (
        existingAlert &&
        latestGPS &&
        ageSeconds <= GPS_RECOVERY_SECONDS
    ) {

        await closeAlert(

            existingAlert,

            "Fresh GPS updates received",

            session
        )

        await createNotificationsService({

            companyId,

            type: "gps_recovered",

            resourceId: trip._id,

            alertId: existingAlert._id,

            eventId:
                `monitor:${existingAlert._id}:recovered`

        }, { session })

        return "resolved"
    }

    return "unchanged"
}


// ==================== OBSOLETE ROUTE ALERTS ====================

const reconcileRouteAlerts = async (
    companyId,
    tripId,
    trip,
    session
) => {

    const alerts = await Alert.find({

        companyId,

        resourceType: "trip",

        resourceId: tripId,

        type: "route_deviation",

        status: {
            $in: ACTIVE_ALERT_STATUSES
        }

    }).session(session)

    if (!alerts.length) return 0

    let resolvedCount = 0

    if (!trip || !trip.isActive) {

        for (const alert of alerts) {

            if (await closeAlert(

                alert,

                "Trip is no longer active",

                session

            )) {

                resolvedCount++
            }
        }

        return resolvedCount
    }

    const currentRoute = await TripRoute.findOne({

        companyId,

        tripId,

        isCurrent: true

    })

        .select("version")

        .session(session)

    if (!currentRoute) return 0

    const prefix = `route_deviation:trip:${tripId}:v`

    const currentKey = `${prefix}${currentRoute.version}`

    for (const alert of alerts) {

        if (
            alert.deduplicationKey.startsWith(prefix) &&
            alert.deduplicationKey !== currentKey
        ) {

            if (await closeAlert(

                alert,

                "Previous route version superseded",

                session

            )) {

                resolvedCount++
            }
        }
    }

    return resolvedCount
}


// ==================== EVALUATE TRIP ====================

const evaluateTripMonitoringService = async (
    companyId,
    tripId,
    options = {}
) => {

    const asOf = options.asOf || new Date()

    const failureSince = options.failureSince || asOf

    return await runTransaction(options, async session => {

        if (!(await isCompanyActive(companyId, session))) {

            return { skipped: true }
        }

        const trip = await Trip.findOne({

            _id: tripId,

            companyId

        }).session(session)

        const gpsAction = await monitorTripGPS(

            companyId,

            tripId,

            trip,

            asOf,

            session
        )

        const failureAction = await monitorFailure(

            trip,

            "trip",

            failureSince,

            asOf,

            session
        )

        const obsoleteRoutesResolved = await reconcileRouteAlerts(

            companyId,

            tripId,

            trip,

            session
        )

        return {

            gpsAction,

            failureAction,

            obsoleteRoutesResolved
        }
    })
}


// ==================== EVALUATE DELIVERY ====================

const evaluateDeliveryMonitoringService = async (
    companyId,
    deliveryId,
    options = {}
) => {

    const asOf = options.asOf || new Date()

    const failureSince = options.failureSince || asOf

    return await runTransaction(options, async session => {

        if (!(await isCompanyActive(companyId, session))) {

            return { skipped: true }
        }

        const delivery = await Delivery.findOne({

            _id: deliveryId,

            companyId

        }).session(session)

        const key =
            `monitor:delivery_delayed:delivery:${deliveryId}`

        const existingAlert = await findActiveAlert(

            companyId,

            key,

            session
        )

        const overdue = Boolean(

            delivery &&

            PENDING_DELIVERY_STATUSES.includes(delivery.status) &&

            delivery.expectedDeliveryAt &&

            delivery.expectedDeliveryAt <= asOf
        )

        let delayAction = "unchanged"

        if (overdue) {

            const result = await openAlert({

                companyId,

                type: "delivery_delayed",

                title: "Delivery overdue",

                message:
                    `Delivery ${delivery.trackingNumber} has exceeded its expected delivery time.`,

                severity: "high",

                resourceType: "delivery",

                resourceId: delivery._id,

                deduplicationKey: key,

                metadata: {

                    expectedDeliveryAt:
                        delivery.expectedDeliveryAt,

                    deliveryStatus: delivery.status
                }

            }, session)

            delayAction = result.action

        } else if (existingAlert) {

            await closeAlert(

                existingAlert,

                "Delivery is no longer in an overdue operational state",

                session
            )

            delayAction = "resolved"
        }

        const failureAction = await monitorFailure(

            delivery,

            "delivery",

            failureSince,

            asOf,

            session
        )

        return {

            delayAction,

            failureAction
        }
    })
}


// ==================== INACTIVE RESOURCE CLEANUP ====================

const reconcileInactiveExpiryAlert = async (
    companyId,
    alertId
) => {

    return await runTransaction({}, async session => {

        if (!(await isCompanyActive(companyId, session))) {

            return false
        }

        const alert = await Alert.findOne({

            _id: alertId,

            companyId,

            type: {
                $in: EXPIRY_ALERT_TYPES
            },

            status: {
                $in: ACTIVE_ALERT_STATUSES
            }

        }).session(session)

        if (!alert) return false

        let eligible = true

        if (alert.resourceType === "driver") {

            const driver = await Driver.findOne({

                _id: alert.resourceId,

                companyId

            }).session(session)

            eligible = Boolean(

                driver &&

                await User.exists({

                    _id: driver.userId,

                    companyId,

                    role: "driver",

                    isActive: true

                }).session(session)
            )

        } else if (alert.resourceType === "vehicle") {

            eligible = Boolean(

                await Vehicle.exists({

                    _id: alert.resourceId,

                    companyId,

                    isActive: true

                }).session(session)
            )
        }

        if (!eligible) {

            return await closeAlert(

                alert,

                "Resource is no longer eligible for active expiry monitoring",

                session
            )
        }

        return false
    })
}


// ==================== COMPANY MONITORING SCAN ====================

const scanCompanyMonitoringService = async (
    companyId,
    options
) => {

    const asOf = options.asOf || new Date()

    const failureSince = options.failureSince

    const [

        activeTrips,

        tripsWithAlerts,

        pendingDeliveries,

        deliveriesWithAlerts

    ] = await Promise.all([

        Trip.distinct("_id", {

            companyId,

            $or: [

                {
                    status: "in_progress",
                    isActive: true
                },

                {

                    status: "failed",

                    failedAt: {

                        $gte: failureSince,

                        $lte: asOf
                    }
                }
            ]
        }),

        Alert.distinct("resourceId", {

            companyId,

            resourceType: "trip",

            type: {
                $in: ["gps_stale", "route_deviation"]
            },

            status: {
                $in: ACTIVE_ALERT_STATUSES
            }
        }),

        Delivery.distinct("_id", {

            companyId,

            $or: [

                {

                    status: {
                        $in: PENDING_DELIVERY_STATUSES
                    },

                    expectedDeliveryAt: {
                        $lte: asOf
                    }
                },

                {

                    status: "failed",

                    failedAt: {

                        $gte: failureSince,

                        $lte: asOf
                    }
                }
            ]
        }),

        Alert.distinct("resourceId", {

            companyId,

            resourceType: "delivery",

            type: "delivery_delayed",

            status: {
                $in: ACTIVE_ALERT_STATUSES
            }
        })
    ])

    const tripIds = new Set(

        [...activeTrips, ...tripsWithAlerts]
            .map(id => id.toString())
    )

    const deliveryIds = new Set(

        [...pendingDeliveries, ...deliveriesWithAlerts]
            .map(id => id.toString())
    )

    const result = {

        tripsScanned: 0,

        deliveriesScanned: 0,

        errors: []
    }

    for (const tripId of tripIds) {

        try {

            await evaluateTripMonitoringService(

                companyId,

                tripId,

                { asOf, failureSince }
            )

            result.tripsScanned++

        } catch (error) {

            result.errors.push({

                resourceType: "trip",

                resourceId: tripId,

                message: error.message
            })
        }
    }

    for (const deliveryId of deliveryIds) {

        try {

            await evaluateDeliveryMonitoringService(

                companyId,

                deliveryId,

                { asOf, failureSince }
            )

            result.deliveriesScanned++

        } catch (error) {

            result.errors.push({

                resourceType: "delivery",

                resourceId: deliveryId,

                message: error.message
            })
        }
    }

    return result
}


// ==================== WORKER STATE ====================

let running = false

let timer = null

let inFlight = null

let nextExpiryScanAt = 0


const readPositiveInteger = (name, fallback) => {

    const value = Number(process.env[name] || fallback)

    if (!Number.isSafeInteger(value) || value < 1) {

        throw new Error(`Invalid ${name}`)
    }

    return value
}


// ==================== MONITORING CYCLE ====================

const runMonitoringCycle = async settings => {

    const asOf = new Date()

    const expiryDue = Date.now() >= nextExpiryScanAt

    const companies = await Company.find({

        isActive: true

    }).select("_id").lean()

    for (const company of companies) {

        try {

            const result = await scanCompanyMonitoringService(

                company._id,

                {
                    asOf,

                    failureSince: settings.failureSince
                }
            )

            for (const error of result.errors) {

                console.error(

                    "Alert monitoring error:",

                    error.resourceId,

                    error.message
                )
            }

            if (expiryDue) {

                const expiryResult =
                    await scanCompanyExpiryAlertsService(company._id)

                if (expiryResult.errors?.length) {

                    console.error(

                        "Expiry monitoring errors:",

                        expiryResult.errors
                    )
                }

                const activeExpiryAlerts = await Alert.find({

                    companyId: company._id,

                    type: {
                        $in: EXPIRY_ALERT_TYPES
                    },

                    status: {
                        $in: ACTIVE_ALERT_STATUSES
                    }

                }).select("_id").lean()

                for (const alert of activeExpiryAlerts) {

                    await reconcileInactiveExpiryAlert(

                        company._id,

                        alert._id
                    )
                }
            }

        } catch (error) {

            console.error(

                "Company alert scan failed:",

                company._id.toString(),

                error.message
            )
        }
    }

    if (expiryDue) {

        nextExpiryScanAt =
            Date.now() + settings.expiryIntervalMs
    }

    console.log(
        `Alert monitoring cycle completed for ${companies.length} companies`
    )
}


// ==================== START WORKER ====================

const startAlertMonitoringWorker = () => {

    if (process.env.ALERT_MONITOR_ENABLED !== "true") {

        console.log("Automated alert monitoring disabled")

        return
    }

    if (running) return

    const failureSince = new Date(
        process.env.ALERT_MONITORING_START_AT || ""
    )

    if (Number.isNaN(failureSince.getTime())) {

        throw new Error(
            "Valid ALERT_MONITORING_START_AT is required"
        )
    }

    const settings = {

        failureSince,

        intervalMs: readPositiveInteger(

            "ALERT_MONITOR_INTERVAL_SECONDS",

            60

        ) * 1000,

        expiryIntervalMs: readPositiveInteger(

            "ALERT_EXPIRY_SCAN_INTERVAL_SECONDS",

            3600

        ) * 1000
    }

    running = true

    nextExpiryScanAt = 0

    const tick = () => {

        if (!running) return

        inFlight = runMonitoringCycle(settings)

            .catch(error => {

                console.error(

                    "Alert monitoring cycle failed:",

                    error.message
                )
            })

            .finally(() => {

                inFlight = null

                if (running) {

                    timer = setTimeout(

                        tick,

                        settings.intervalMs
                    )
                }
            })
    }

    console.log("Automated alert monitoring worker running")

    tick()
}


// ==================== STOP WORKER ====================

const stopAlertMonitoringWorker = async () => {

    running = false

    if (timer) {

        clearTimeout(timer)

        timer = null
    }

    if (inFlight) {

        await inFlight
    }
}


// ==================== EXPORTS ====================

module.exports = {

    evaluateTripMonitoringService,

    evaluateDeliveryMonitoringService,

    scanCompanyMonitoringService,

    startAlertMonitoringWorker,

    stopAlertMonitoringWorker
}