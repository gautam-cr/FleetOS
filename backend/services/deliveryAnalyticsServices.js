const Delivery = require("../models/deliveryModel")

const createError = require("../utils/createError")

const {

    validateQueryFields,

    getAnalyticsPeriod,

    calculatePercentage,

    millisecondsToMinutes,

    runCompanyAnalyticsSnapshot

} = require("../utils/analyticsReportUtils")


// ==================== CONSTANTS ====================

const DELIVERY_STATUSES = [

    "created",

    "assigned",

    "in_transit",

    "arrived",

    "delivered",

    "cancelled",

    "failed"
]

const PENDING_STATUSES = [

    "created",

    "assigned",

    "in_transit",

    "arrived"
]

const DELIVERY_PRIORITIES = [

    "low",

    "normal",

    "high",

    "urgent"
]


// ==================== BREAKDOWN HELPER ====================

const createBreakdown = (
    values,
    rows
) => {

    const result = Object.fromEntries(

        [...values, "unknown"].map(

            value => [value, 0]
        )
    )

    for (const row of rows) {

        const key = (

            typeof row._id === "string" &&

            Object.hasOwn(result, row._id)

        )

            ? row._id

            : "unknown"

        result[key] += row.count
    }

    return result
}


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


// ==================== ORDER COHORT ANALYTICS ====================

const getCreatedOrderAnalytics = async (

    baseFilter,

    period,

    asOf,

    session
) => {

    const pendingCondition = {

        $in: [

            "$status",

            PENDING_STATUSES
        ]
    }

    const overdueCondition = {

        $and: [

            pendingCondition,

            isDate("$expectedDeliveryAt"),

            {

                $lte: [

                    "$expectedDeliveryAt",

                    asOf
                ]
            }
        ]
    }

    const [result] = await Delivery.aggregate([

        {

            $match: {

                ...baseFilter,

                createdAt: {

                    $gte: period.startAt,

                    $lt: period.endExclusiveAt,

                    $lte: asOf
                }
            }
        },

        {

            $facet: {

                summary: [

                    {

                        $group: {

                            _id: null,

                            totalCreated: {

                                $sum: 1
                            },

                            pendingNow:

                                countIf(pendingCondition),

                            overdueNow:

                                countIf(overdueCondition)
                        }
                    }
                ],

                statuses: [

                    {

                        $group: {

                            _id: "$status",

                            count: {

                                $sum: 1
                            }
                        }
                    }
                ],

                priorities: [

                    {

                        $group: {

                            _id: "$priority",

                            count: {

                                $sum: 1
                            }
                        }
                    }
                ]
            }
        }

    ]).session(session)

    const summary = result?.summary?.[0] || {}

    return {

        totalCreated:

            summary.totalCreated || 0,

        pendingNow:

            summary.pendingNow || 0,

        overdueNow:

            summary.overdueNow || 0,

        byCurrentStatus: createBreakdown(

            DELIVERY_STATUSES,

            result?.statuses || []
        ),

        byPriority: createBreakdown(

            DELIVERY_PRIORITIES,

            result?.priorities || []
        )
    }
}


// ==================== DELIVERY OUTCOME ANALYTICS ====================

const getDeliveryOutcomeAnalytics = async (

    baseFilter,

    period,

    asOf,

    session
) => {

    const dateRange = {

        $gte: period.startAt,

        $lt: period.endExclusiveAt,

        $lte: asOf
    }

    const deliveredCondition = {

        $eq: [

            "$status",

            "delivered"
        ]
    }

    const validDeadline = {

        $and: [

            deliveredCondition,

            isDate("$expectedDeliveryAt")
        ]
    }

    const onTimeCondition = {

        $and: [

            validDeadline,

            {

                $lte: [

                    "$deliveredAt",

                    "$expectedDeliveryAt"
                ]
            }
        ]
    }

    const lateCondition = {

        $and: [

            validDeadline,

            {

                $gt: [

                    "$deliveredAt",

                    "$expectedDeliveryAt"
                ]
            }
        ]
    }

    const validTransitDuration = {

        $and: [

            deliveredCondition,

            isDate("$pickedUpAt"),

            {

                $gte: [

                    "$deliveredAt",

                    "$pickedUpAt"
                ]
            }
        ]
    }

    const validTurnaroundDuration = {

        $and: [

            deliveredCondition,

            isDate("$createdAt"),

            {

                $gte: [

                    "$deliveredAt",

                    "$createdAt"
                ]
            }
        ]
    }

    const [result] = await Delivery.aggregate([

        {

            $match: {

                ...baseFilter,

                $or: [

                    {

                        status: "delivered",

                        deliveredAt: dateRange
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

                delivered:

                    countIf(deliveredCondition),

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

                transitSamples:

                    countIf(validTransitDuration),

                turnaroundSamples:

                    countIf(validTurnaroundDuration),

                averageTransitMs: averageDuration(

                    validTransitDuration,

                    "$pickedUpAt",

                    "$deliveredAt"
                ),

                averageTurnaroundMs: averageDuration(

                    validTurnaroundDuration,

                    "$createdAt",

                    "$deliveredAt"
                ),

                averageLateMs: averageDuration(

                    lateCondition,

                    "$expectedDeliveryAt",

                    "$deliveredAt"
                )
            }
        }

    ]).session(session)

    const row = result || {}

    const delivered = row.delivered || 0

    const failed = row.failed || 0

    const cancelled = row.cancelled || 0

    const onTime = row.onTime || 0

    const late = row.late || 0

    const classifiedDeliveries = onTime + late

    const measuredOutcomes = delivered + failed

    return {

        activity: {

            delivered,

            failed,

            cancelled,

            totalClosed:

                delivered + failed + cancelled,

            measuredOutcomes,

            successRatePercent: calculatePercentage(

                delivered,

                measuredOutcomes
            ),

            failureRatePercent: calculatePercentage(

                failed,

                measuredOutcomes
            )
        },

        performance: {

            onTimeDelivery: {

                onTime,

                late,

                unclassified:

                    delivered - classifiedDeliveries,

                classifiedDeliveries,

                ratePercent: calculatePercentage(

                    onTime,

                    classifiedDeliveries
                )
            },

            duration: {

                averageTransitMinutes:

                    millisecondsToMinutes(

                        row.averageTransitMs
                    ),

                transitSamples:

                    row.transitSamples || 0,

                averageTurnaroundMinutes:

                    millisecondsToMinutes(

                        row.averageTurnaroundMs
                    ),

                turnaroundSamples:

                    row.turnaroundSamples || 0,

                averageLateMinutes:

                    millisecondsToMinutes(

                        row.averageLateMs
                    ),

                lateSamples: late
            }
        }
    }
}


// ==================== DELIVERY PERFORMANCE REPORT ====================

const getDeliveryPerformanceService = async (

    companyId,

    userId,

    query = {}
) => {

    validateQueryFields(

        query,

        [

            "from",

            "to",

            "priority"
        ]
    )

    if (query.priority !== undefined) {

        if (

            typeof query.priority !== "string" ||

            !DELIVERY_PRIORITIES.includes(query.priority)

        ) {

            throw createError(

                "Invalid delivery priority",

                400
            )
        }
    }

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

            if (query.priority !== undefined) {

                baseFilter.priority = query.priority
            }

            const cohort = await getCreatedOrderAnalytics(

                baseFilter,

                period,

                asOf,

                session
            )

            const outcomes = await getDeliveryOutcomeAnalytics(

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

                    priority: query.priority || null
                },

                cohort,

                activity: outcomes.activity,

                performance: outcomes.performance
            }
        }
    )
}


// ==================== EXPORTS ====================

module.exports = {

    getDeliveryPerformanceService
}