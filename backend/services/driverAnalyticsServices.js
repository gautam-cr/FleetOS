const mongoose = require("mongoose")

const Driver = require("../models/driverModel")
const User = require("../models/userModel")
const Trip = require("../models/tripModel")
const Delivery = require("../models/deliveryModel")

const createError = require("../utils/createError")

const {
    validateQueryFields,
    getAnalyticsPeriod,
    roundTwoDecimals,
    calculatePercentage,
    millisecondsToMinutes,
    runCompanyAnalyticsSnapshot
} = require("../utils/analyticsReportUtils")


// ==================== CONSTANTS ====================

const ACCOUNT_STATUSES = [
    "active",
    "inactive",
    "unlinked"
]


// ==================== METRIC HELPERS ====================

const countIf = condition => ({
    $sum: {
        $cond: [condition, 1, 0]
    }
})

const sumIf = (condition, expression) => ({
    $sum: {
        $cond: [condition, expression, 0]
    }
})

const isDate = field => ({
    $eq: [
        { $type: field },
        "date"
    ]
})

const inPeriod = (field, period, asOf) => ({
    $and: [
        isDate(field),
        { $gte: [field, period.startAt] },
        { $lt: [field, period.endExclusiveAt] },
        { $lte: [field, asOf] }
    ]
})

const getDateRange = (period, asOf) => ({
    $gte: period.startAt,
    $lt: period.endExclusiveAt,
    $lte: asOf
})


// ==================== PAGINATION ====================

const parsePositiveInteger = (
    value,
    fallback,
    field,
    maximum
) => {

    if (value === undefined) return fallback

    if (
        typeof value !== "string" ||
        !/^[1-9]\d*$/.test(value)
    ) {

        throw createError(`Invalid ${field}`, 400)
    }

    const number = Number(value)

    if (
        !Number.isSafeInteger(number) ||
        number > maximum
    ) {

        throw createError(`Invalid ${field}`, 400)
    }

    return number
}


// ==================== DEFAULT METRICS ====================

const createTripMetrics = () => ({
    started: 0,
    startedBySchedule: 0,
    startedLate: 0,

    completed: 0,
    failed: 0,
    cancelled: 0,

    completedOnTime: 0,
    completedLate: 0,

    durationSamples: 0,
    totalDurationMs: 0,

    distanceSamples: 0,
    totalDistanceKm: 0
})

const createDeliveryMetrics = () => ({
    delivered: 0,
    failed: 0,

    onTime: 0,
    late: 0,

    transitSamples: 0,
    totalTransitMs: 0
})

const addMetrics = (target, source = {}) => {

    for (const field of Object.keys(target)) {

        target[field] += source[field] || 0
    }

    return target
}


// ==================== TRIP PERFORMANCE AGGREGATION ====================

const aggregateDriverTrips = async (
    companyId,
    driverIds,
    period,
    asOf,
    session
) => {

    if (!driverIds.length) return []

    const dateRange = getDateRange(
        period,
        asOf
    )

    const started = inPeriod(
        "$startedAt",
        period,
        asOf
    )

    const completed = {
        $and: [
            {
                $eq: ["$status", "completed"]
            },
            inPeriod(
                "$completedAt",
                period,
                asOf
            )
        ]
    }

    const failed = {
        $and: [
            {
                $eq: ["$status", "failed"]
            },
            inPeriod(
                "$failedAt",
                period,
                asOf
            )
        ]
    }

    const cancelled = {
        $and: [
            {
                $eq: ["$status", "cancelled"]
            },
            inPeriod(
                "$cancelledAt",
                period,
                asOf
            )
        ]
    }

    const startedBySchedule = {
        $and: [
            started,
            isDate("$scheduledStartAt"),
            {
                $lte: [
                    "$startedAt",
                    "$scheduledStartAt"
                ]
            }
        ]
    }

    const startedLate = {
        $and: [
            started,
            isDate("$scheduledStartAt"),
            {
                $gt: [
                    "$startedAt",
                    "$scheduledStartAt"
                ]
            }
        ]
    }

    const completedOnTime = {
        $and: [
            completed,
            isDate("$expectedEndAt"),
            {
                $lte: [
                    "$completedAt",
                    "$expectedEndAt"
                ]
            }
        ]
    }

    const completedLate = {
        $and: [
            completed,
            isDate("$expectedEndAt"),
            {
                $gt: [
                    "$completedAt",
                    "$expectedEndAt"
                ]
            }
        ]
    }

    const validDuration = {
        $and: [
            completed,
            isDate("$startedAt"),
            {
                $gte: [
                    "$completedAt",
                    "$startedAt"
                ]
            }
        ]
    }

    const validDistance = {
        $and: [
            completed,
            { $isNumber: "$startOdometerKm" },
            { $isNumber: "$endOdometerKm" },
            {
                $gte: [
                    "$startOdometerKm",
                    0
                ]
            },
            {
                $gte: [
                    "$endOdometerKm",
                    "$startOdometerKm"
                ]
            },
            {
                $lte: [
                    "$startOdometerKm",
                    Number.MAX_VALUE
                ]
            },
            {
                $lte: [
                    "$endOdometerKm",
                    Number.MAX_VALUE
                ]
            }
        ]
    }

    return await Trip.aggregate([

        {
            $match: {

                companyId,

                driverId: {
                    $in: driverIds
                },

                $or: [
                    {
                        startedAt: dateRange
                    },
                    {
                        status: "completed",
                        completedAt: dateRange
                    },
                    {
                        status: "failed",
                        failedAt: dateRange
                    },
                    {
                        status: "cancelled",
                        cancelledAt: dateRange
                    }
                ]
            }
        },

        {
            $group: {

                _id: "$driverId",

                started:
                    countIf(started),

                startedBySchedule:
                    countIf(startedBySchedule),

                startedLate:
                    countIf(startedLate),

                completed:
                    countIf(completed),

                failed:
                    countIf(failed),

                cancelled:
                    countIf(cancelled),

                completedOnTime:
                    countIf(completedOnTime),

                completedLate:
                    countIf(completedLate),

                durationSamples:
                    countIf(validDuration),

                totalDurationMs: sumIf(
                    validDuration,
                    {
                        $subtract: [
                            "$completedAt",
                            "$startedAt"
                        ]
                    }
                ),

                distanceSamples:
                    countIf(validDistance),

                totalDistanceKm: sumIf(
                    validDistance,
                    {
                        $subtract: [
                            "$endOdometerKm",
                            "$startOdometerKm"
                        ]
                    }
                )
            }
        }

    ]).session(session)
}


// ==================== DELIVERY PERFORMANCE AGGREGATION ====================

const aggregateDriverDeliveries = async (
    companyId,
    driverIds,
    period,
    asOf,
    session
) => {

    if (!driverIds.length) return []

    const dateRange = getDateRange(
        period,
        asOf
    )

    const delivered = {
        $eq: ["$status", "delivered"]
    }

    const onTime = {
        $and: [
            delivered,
            isDate("$expectedDeliveryAt"),
            {
                $lte: [
                    "$deliveredAt",
                    "$expectedDeliveryAt"
                ]
            }
        ]
    }

    const late = {
        $and: [
            delivered,
            isDate("$expectedDeliveryAt"),
            {
                $gt: [
                    "$deliveredAt",
                    "$expectedDeliveryAt"
                ]
            }
        ]
    }

    const validTransit = {
        $and: [
            delivered,
            isDate("$pickedUpAt"),
            {
                $gte: [
                    "$deliveredAt",
                    "$pickedUpAt"
                ]
            }
        ]
    }

    return await Delivery.aggregate([

        {
            $match: {

                companyId,

                assignedDriver: {
                    $in: driverIds
                },

                $or: [
                    {
                        status: "delivered",
                        deliveredAt: dateRange
                    },
                    {
                        status: "failed",
                        failedAt: dateRange
                    }
                ]
            }
        },

        {
            $group: {

                _id: "$assignedDriver",

                delivered:
                    countIf(delivered),

                failed: countIf({
                    $eq: ["$status", "failed"]
                }),

                onTime:
                    countIf(onTime),

                late:
                    countIf(late),

                transitSamples:
                    countIf(validTransit),

                totalTransitMs: sumIf(
                    validTransit,
                    {
                        $subtract: [
                            "$deliveredAt",
                            "$pickedUpAt"
                        ]
                    }
                )
            }
        }

    ]).session(session)
}


// ==================== FORMAT TRIP PERFORMANCE ====================

const formatTripMetrics = metrics => ({

    started: metrics.started,

    completed: metrics.completed,

    failed: metrics.failed,

    cancelled: metrics.cancelled,

    successRatePercent: calculatePercentage(

        metrics.completed,

        metrics.completed + metrics.failed
    ),

    departurePunctuality: {

        startedBySchedule:
            metrics.startedBySchedule,

        startedLate:
            metrics.startedLate,

        unclassified:

            metrics.started -

            metrics.startedBySchedule -

            metrics.startedLate,

        ratePercent: calculatePercentage(

            metrics.startedBySchedule,

            metrics.startedBySchedule +

            metrics.startedLate
        )
    },

    completionPunctuality: {

        onTime:
            metrics.completedOnTime,

        late:
            metrics.completedLate,

        unclassified:

            metrics.completed -

            metrics.completedOnTime -

            metrics.completedLate,

        ratePercent: calculatePercentage(

            metrics.completedOnTime,

            metrics.completedOnTime +

            metrics.completedLate
        )
    },

    duration: {

        samples:
            metrics.durationSamples,

        averageMinutes:

            metrics.durationSamples

                ? millisecondsToMinutes(

                    metrics.totalDurationMs /

                    metrics.durationSamples
                )

                : null
    },

    distance: {

        measuredCompletedTrips:
            metrics.distanceSamples,

        totalKm:

            metrics.distanceSamples

                ? roundTwoDecimals(

                    metrics.totalDistanceKm
                )

                : null,

        averageKm:

            metrics.distanceSamples

                ? roundTwoDecimals(

                    metrics.totalDistanceKm /

                    metrics.distanceSamples
                )

                : null
    }
})


// ==================== FORMAT DELIVERY PERFORMANCE ====================

const formatDeliveryMetrics = metrics => ({

    delivered: metrics.delivered,

    failed: metrics.failed,

    successRatePercent: calculatePercentage(

        metrics.delivered,

        metrics.delivered + metrics.failed
    ),

    onTimeDelivery: {

        onTime: metrics.onTime,

        late: metrics.late,

        unclassified:

            metrics.delivered -

            metrics.onTime -

            metrics.late,

        ratePercent: calculatePercentage(

            metrics.onTime,

            metrics.onTime + metrics.late
        )
    },

    transit: {

        samples:
            metrics.transitSamples,

        averageMinutes:

            metrics.transitSamples

                ? millisecondsToMinutes(

                    metrics.totalTransitMs /

                    metrics.transitSamples
                )

                : null
    }
})


// ==================== DRIVER PERFORMANCE SERVICE ====================

const getDriverPerformanceService = async (
    companyId,
    userId,
    query = {}
) => {

    validateQueryFields(query, [

        "from",
        "to",
        "driverId",
        "accountStatus",
        "page",
        "limit"
    ])

    let driverId = null

    if (query.driverId !== undefined) {

        if (
            typeof query.driverId !== "string" ||

            !mongoose.isObjectIdOrHexString(query.driverId)
        ) {

            throw createError(
                "Invalid driver ID",
                400
            )
        }

        driverId = new mongoose.Types.ObjectId(
            query.driverId
        )
    }

    if (query.accountStatus !== undefined) {

        if (!ACCOUNT_STATUSES.includes(query.accountStatus)) {

            throw createError(
                "Invalid account status",
                400
            )
        }
    }

    const page = parsePositiveInteger(
        query.page,
        1,
        "page",
        100000
    )

    const limit = parsePositiveInteger(
        query.limit,
        20,
        "limit",
        100
    )

    return await runCompanyAnalyticsSnapshot(

        companyId,

        userId,

        async ({
            companyId,
            company,
            session,
            asOf
        }) => {

            const period = getAnalyticsPeriod(
                query,
                asOf
            )

            const driverFilter = {
                companyId
            }

            if (driverId) {

                driverFilter._id = driverId
            }


// ==================== DRIVER PROFILES ====================

            const profiles = await Driver.find(
                driverFilter
            )
                .select("userId availabilityStatus")
                .session(session)
                .lean()

            if (driverId && profiles.length === 0) {

                throw createError(
                    "Driver not found",
                    404
                )
            }


// ==================== LINKED USER ACCOUNTS ====================

            const users = await User.find({

                companyId,

                role: "driver",

                _id: {

                    $in: profiles

                        .map(profile => profile.userId)

                        .filter(Boolean)
                }

            })
                .select("name isActive")
                .session(session)
                .lean()

            const userMap = new Map(

                users.map(user => [

                    user._id.toString(),

                    user
                ])
            )

            let drivers = profiles.map(profile => {

                const user = userMap.get(

                    profile.userId?.toString()
                )

                const accountStatus = !user

                    ? "unlinked"

                    : user.isActive === true

                        ? "active"

                        : "inactive"

                return {

                    driverId: profile._id,

                    name: user?.name || null,

                    accountStatus,

                    availabilityStatus:
                        profile.availabilityStatus
                }
            })

            if (query.accountStatus !== undefined) {

                drivers = drivers.filter(

                    driver =>

                        driver.accountStatus ===

                        query.accountStatus
                )
            }

            const selectedDriverIds = drivers.map(

                driver => driver.driverId
            )


// ==================== CALCULATE PERFORMANCE ====================

            const tripRows = await aggregateDriverTrips(

                companyId,

                selectedDriverIds,

                period,

                asOf,

                session
            )

            const deliveryRows = await aggregateDriverDeliveries(

                companyId,

                selectedDriverIds,

                period,

                asOf,

                session
            )

            const tripMap = new Map(

                tripRows.map(row => [

                    row._id.toString(),

                    row
                ])
            )

            const deliveryMap = new Map(

                deliveryRows.map(row => [

                    row._id.toString(),

                    row
                ])
            )

            const tripTotals = createTripMetrics()

            const deliveryTotals = createDeliveryMetrics()

            const accountTotals = {

                active: 0,

                inactive: 0,

                unlinked: 0
            }


// ==================== BUILD DRIVER REPORTS ====================

            const results = drivers.map(driver => {

                const key = driver.driverId.toString()

                const trips = addMetrics(

                    createTripMetrics(),

                    tripMap.get(key)
                )

                const deliveries = addMetrics(

                    createDeliveryMetrics(),

                    deliveryMap.get(key)
                )

                addMetrics(tripTotals, trips)

                addMetrics(deliveryTotals, deliveries)

                accountTotals[driver.accountStatus]++

                return {

                    ...driver,

                    trips: formatTripMetrics(trips),

                    deliveries: formatDeliveryMetrics(deliveries)
                }
            })

            results.sort((first, second) => {

                return (

                    second.trips.completed -

                    first.trips.completed

                ) || String(first.driverId).localeCompare(

                    String(second.driverId)
                )
            })

            const totalPages = Math.ceil(

                results.length / limit
            )


// ==================== RETURN REPORT ====================

            return {

                companyId,

                companyName: company.name,

                generatedAt: asOf,

                timezone: "Asia/Kolkata",

                period,

                filters: {

                    driverId,

                    accountStatus:
                        query.accountStatus || null
                },

                summary: {

                    drivers: {

                        totalProfiles: results.length,

                        ...accountTotals
                    },

                    trips:
                        formatTripMetrics(tripTotals),

                    deliveries:
                        formatDeliveryMetrics(deliveryTotals)
                },

                drivers: results.slice(

                    (page - 1) * limit,

                    page * limit
                ),

                pagination: {

                    currentPage: page,

                    limit,

                    totalDrivers: results.length,

                    totalPages,

                    hasNextPage: page < totalPages,

                    hasPreviousPage: page > 1
                }
            }
        }
    )
}


// ==================== EXPORTS ====================

module.exports = {

    getDriverPerformanceService
}