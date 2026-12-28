const mongoose = require("mongoose")

const Trip = require("../models/tripModel")

const Driver = require("../models/driverModel")

const Vehicle = require("../models/vehicleModel")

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

const TRIP_STATUSES = [

    "assigned",

    "in_progress",

    "completed",

    "cancelled",

    "failed"
]


// ==================== AGGREGATION HELPERS ====================

const countIf = condition => ({

    $sum: {

        $cond: [

            condition,

            1,

            0
        ]
    }
})


const isDate = field => ({

    $eq: [

        { $type: field },

        "date"
    ]
})


const averageDuration = (

    condition,

    startField,

    endField

) => ({

    $avg: {

        $cond: [

            condition,

            {

                $subtract: [

                    endField,

                    startField
                ]
            },

            null
        ]
    }
})


const getDateRange = (period, asOf) => ({

    $gte: period.startAt,

    $lt: period.endExclusiveAt,

    $lte: asOf
})


// ==================== FILTER VALIDATION ====================

const validateResourceId = (value, field) => {

    if (value === undefined) {

        return null
    }

    if (

        typeof value !== "string" ||

        !mongoose.isObjectIdOrHexString(value)

    ) {

        throw createError(`Invalid ${field}`, 400)
    }

    return new mongoose.Types.ObjectId(value)
}


// ==================== TRIP COHORT ANALYTICS ====================

const getTripCohort = async (

    baseFilter,

    period,

    asOf,

    session
) => {

    const activeCondition = {

        $and: [

            {

                $eq: [

                    "$isActive",

                    true
                ]
            },

            {

                $in: [

                    "$status",

                    ["assigned", "in_progress"]
                ]
            }
        ]
    }

    const overdueCondition = {

        $and: [

            activeCondition,

            isDate("$expectedEndAt"),

            {

                $lte: [

                    "$expectedEndAt",

                    asOf
                ]
            }
        ]
    }

    const overdueDeparture = {

        $and: [

            activeCondition,

            {

                $eq: [

                    "$status",

                    "assigned"
                ]
            },

            isDate("$scheduledStartAt"),

            {

                $lte: [

                    "$scheduledStartAt",

                    asOf
                ]
            }
        ]
    }

    const rows = await Trip.aggregate([

        {

            $match: {

                ...baseFilter,

                createdAt: getDateRange(

                    period,

                    asOf
                )
            }
        },

        {

            $group: {

                _id: "$status",

                count: {

                    $sum: 1
                },

                activeReservations:

                    countIf(activeCondition),

                overdueNow:

                    countIf(overdueCondition),

                overdueDeparturesNow:

                    countIf(overdueDeparture)
            }
        }

    ]).session(session)

    const byCurrentStatus = Object.fromEntries(

        [...TRIP_STATUSES, "unknown"].map(

            status => [status, 0]
        )
    )

    let totalCreated = 0

    let activeReservations = 0

    let overdueNow = 0

    let overdueDeparturesNow = 0

    for (const row of rows) {

        const key = (

            typeof row._id === "string" &&

            Object.hasOwn(

                byCurrentStatus,

                row._id
            )

        )

            ? row._id

            : "unknown"

        byCurrentStatus[key] += row.count

        totalCreated += row.count

        activeReservations += row.activeReservations

        overdueNow += row.overdueNow

        overdueDeparturesNow += row.overdueDeparturesNow
    }

    return {

        totalCreated,

        activeReservations,

        overdueNow,

        overdueDeparturesNow,

        byCurrentStatus
    }
}


// ==================== DEPARTURE PERFORMANCE ====================

const getDeparturePerformance = async (

    baseFilter,

    period,

    asOf,

    session
) => {

    const validSchedule =

        isDate("$scheduledStartAt")

    const startedBySchedule = {

        $and: [

            validSchedule,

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

            validSchedule,

            {

                $gt: [

                    "$startedAt",

                    "$scheduledStartAt"
                ]
            }
        ]
    }

    const [result] = await Trip.aggregate([

        {

            $match: {

                ...baseFilter,

                startedAt: getDateRange(

                    period,

                    asOf
                )
            }
        },

        {

            $group: {

                _id: null,

                started: {

                    $sum: 1
                },

                startedBySchedule:

                    countIf(startedBySchedule),

                startedLate:

                    countIf(startedLate),

                averageLateDepartureMs:

                    averageDuration(

                        startedLate,

                        "$scheduledStartAt",

                        "$startedAt"
                    )
            }
        }

    ]).session(session)

    const row = result || {}

    const started = row.started || 0

    const onTime = row.startedBySchedule || 0

    const late = row.startedLate || 0

    const classified = onTime + late

    return {

        started,

        startedBySchedule: onTime,

        startedLate: late,

        unclassified: started - classified,

        classifiedDepartures: classified,

        punctualityRatePercent:

            calculatePercentage(

                onTime,

                classified
            ),

        averageLateDepartureMinutes:

            millisecondsToMinutes(

                row.averageLateDepartureMs
            ),

        lateDepartureSamples: late
    }
}


// ==================== TRIP OUTCOME PERFORMANCE ====================

const getTripOutcomePerformance = async (

    baseFilter,

    period,

    asOf,

    session
) => {

    const dateRange = getDateRange(

        period,

        asOf
    )

    const completedCondition = {

        $eq: [

            "$status",

            "completed"
        ]
    }

    const validDeadline = {

        $and: [

            completedCondition,

            isDate("$expectedEndAt")
        ]
    }

    const onTimeCondition = {

        $and: [

            validDeadline,

            {

                $lte: [

                    "$completedAt",

                    "$expectedEndAt"
                ]
            }
        ]
    }

    const lateCondition = {

        $and: [

            validDeadline,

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

            completedCondition,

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

            completedCondition,

            {

                $isNumber: "$startOdometerKm"
            },

            {

                $isNumber: "$endOdometerKm"
            },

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

    const [result] = await Trip.aggregate([

        {

            $match: {

                ...baseFilter,

                $or: [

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

                _id: null,

                completed:

                    countIf(completedCondition),

                failed: countIf({

                    $eq: [

                        "$status",

                        "failed"
                    ]
                }),

                cancelled: countIf({

                    $eq: [

                        "$status",

                        "cancelled"
                    ]
                }),

                onTime:

                    countIf(onTimeCondition),

                late:

                    countIf(lateCondition),

                durationSamples:

                    countIf(validDuration),

                averageTripDurationMs:

                    averageDuration(

                        validDuration,

                        "$startedAt",

                        "$completedAt"
                    ),

                averageLateCompletionMs:

                    averageDuration(

                        lateCondition,

                        "$expectedEndAt",

                        "$completedAt"
                    ),

                distanceSamples:

                    countIf(validDistance),

                totalDistanceKm: {

                    $sum: {

                        $cond: [

                            validDistance,

                            {

                                $subtract: [

                                    "$endOdometerKm",

                                    "$startOdometerKm"
                                ]
                            },

                            0
                        ]
                    }
                }
            }
        }

    ]).session(session)

    const row = result || {}

    const completed = row.completed || 0

    const failed = row.failed || 0

    const cancelled = row.cancelled || 0

    const measuredOutcomes = completed + failed

    const onTime = row.onTime || 0

    const late = row.late || 0

    const classifiedCompletions = onTime + late

    const distanceSamples = row.distanceSamples || 0

    return {

        activity: {

            completed,

            failed,

            cancelled,

            totalClosed:

                completed + failed + cancelled,

            measuredOutcomes,

            successRatePercent:

                calculatePercentage(

                    completed,

                    measuredOutcomes
                ),

            failureRatePercent:

                calculatePercentage(

                    failed,

                    measuredOutcomes
                )
        },

        performance: {

            completionPunctuality: {

                onTime,

                late,

                unclassified:

                    completed - classifiedCompletions,

                classifiedCompletions,

                ratePercent:

                    calculatePercentage(

                        onTime,

                        classifiedCompletions
                    )
            },

            duration: {

                averageTripDurationMinutes:

                    millisecondsToMinutes(

                        row.averageTripDurationMs
                    ),

                durationSamples:

                    row.durationSamples || 0,

                averageLateCompletionMinutes:

                    millisecondsToMinutes(

                        row.averageLateCompletionMs
                    ),

                lateCompletionSamples: late
            },

            distance: {

                measuredCompletedTrips:

                    distanceSamples,

                unmeasuredCompletedTrips:

                    completed - distanceSamples,

                totalDistanceKm: distanceSamples

                    ? roundTwoDecimals(

                        row.totalDistanceKm
                    )

                    : null,

                averageDistanceKm: distanceSamples

                    ? roundTwoDecimals(

                        row.totalDistanceKm /

                        distanceSamples
                    )

                    : null
            }
        }
    }
}


// ==================== TRIP PERFORMANCE REPORT ====================

const getTripPerformanceService = async (

    companyId,

    userId,

    query = {}
) => {

    validateQueryFields(

        query,

        [

            "from",

            "to",

            "driverId",

            "vehicleId"
        ]
    )

    const driverId = validateResourceId(

        query.driverId,

        "driverId"
    )

    const vehicleId = validateResourceId(

        query.vehicleId,

        "vehicleId"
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

            const baseFilter = {

                companyId
            }

            // Historical reports may include inactive resources.

            if (driverId) {

                const driver = await Driver.exists({

                    _id: driverId,

                    companyId

                }).session(session)

                if (!driver) {

                    throw createError(

                        "Driver not found",

                        404
                    )
                }

                baseFilter.driverId = driverId
            }

            if (vehicleId) {

                const vehicle = await Vehicle.exists({

                    _id: vehicleId,

                    companyId

                }).session(session)

                if (!vehicle) {

                    throw createError(

                        "Vehicle not found",

                        404
                    )
                }

                baseFilter.vehicleId = vehicleId
            }

            const cohort = await getTripCohort(

                baseFilter,

                period,

                asOf,

                session
            )

            const departures = await getDeparturePerformance(

                baseFilter,

                period,

                asOf,

                session
            )

            const outcomes = await getTripOutcomePerformance(

                baseFilter,

                period,

                asOf,

                session
            )

            return {

                companyId,

                companyName: company.name,

                generatedAt: asOf,

                timezone: "Asia/Kolkata",

                period,

                filters: {

                    driverId,

                    vehicleId
                },

                cohort,

                departures,

                activity: outcomes.activity,

                performance: outcomes.performance
            }
        }
    )
}


// ==================== EXPORTS ====================

module.exports = {

    getTripPerformanceService
}