const Delivery = require("../models/deliveryModel")
const Trip = require("../models/tripModel")
const Alert = require("../models/alertModel")
const TripRoute = require("../models/tripRouteModel")

const createError = require("../utils/createError")

const {

    validateQueryFields,

    getAnalyticsPeriod,

    roundTwoDecimals,

    calculatePercentage,

    runCompanyAnalyticsSnapshot

} = require("../utils/analyticsReportUtils")


// ==================== CONSTANTS ====================

const TIMEZONE = "Asia/Kolkata"

const DAY_MS = 86400000

const GRANULARITIES = [

    "day",

    "week",

    "month"
]


// ==================== DEFAULT METRICS ====================

const createMetrics = () => ({

    deliveryCreated: 0,

    deliveryDelivered: 0,

    deliveryFailed: 0,

    deliveryCancelled: 0,

    deliveryOnTime: 0,

    deliveryLate: 0,

    tripCreated: 0,

    tripStarted: 0,

    tripCompleted: 0,

    tripFailed: 0,

    tripCancelled: 0,

    tripOnTime: 0,

    tripLate: 0,

    tripDistanceSamples: 0,

    tripDistanceKm: 0,

    alertCreated: 0,

    alertAcknowledged: 0,

    alertResolved: 0,

    routeVersionsSaved: 0,

    optimizedRouteVersionsSaved: 0
})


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


const sumIf = (condition, expression) => ({

    $sum: {

        $cond: [

            condition,

            expression,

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


const addMetrics = (target, source = {}) => {

    for (const key of Object.keys(target)) {

        target[key] += source[key] || 0
    }

    return target
}


// ==================== EVENT AGGREGATION ====================

const aggregateDailyEvents = async (

    Model,

    companyId,

    period,

    asOf,

    definitions,

    additionalFields,

    session
) => {

    const dateRange = {

        $type: "date",

        $gte: period.startAt,

        $lt: period.endExclusiveAt,

        $lte: asOf
    }

    const eventFilters = []

    const facets = {}

    const projection = {

        _id: 0
    }

    for (const field of additionalFields) {

        projection[field] = 1
    }

    for (const [metric, definition] of Object.entries(

        definitions

    )) {

        const eventFilter = {

            ...(definition.match || {}),

            [definition.field]: dateRange
        }

        eventFilters.push(eventFilter)

        projection[definition.field] = 1

        facets[metric] = [

            {

                $match: eventFilter
            },

            {

                $group: {

                    _id: {

                        $dateToString: {

                            format: "%Y-%m-%d",

                            date: `$${definition.field}`,

                            timezone: TIMEZONE
                        }
                    },

                    [metric]: {

                        $sum: 1
                    },

                    ...(definition.metrics || {})
                }
            }
        ]
    }

    const [result] = await Model.aggregate([

        {

            $match: {

                companyId,

                $or: eventFilters
            }
        },

        {

            $project: projection
        },

        {

            $facet: facets
        }

    ]).session(session)

    return result || {}
}


// ==================== DELIVERY TRENDS ====================

const getDeliveryTrends = async (

    companyId,

    period,

    asOf,

    session
) => {

    return await aggregateDailyEvents(

        Delivery,

        companyId,

        period,

        asOf,

        {

            deliveryCreated: {

                field: "createdAt"
            },

            deliveryDelivered: {

                field: "deliveredAt",

                match: {

                    status: "delivered"
                },

                metrics: {

                    deliveryOnTime: countIf({

                        $and: [

                            isDate("$expectedDeliveryAt"),

                            {

                                $lte: [

                                    "$deliveredAt",

                                    "$expectedDeliveryAt"
                                ]
                            }
                        ]
                    }),

                    deliveryLate: countIf({

                        $and: [

                            isDate("$expectedDeliveryAt"),

                            {

                                $gt: [

                                    "$deliveredAt",

                                    "$expectedDeliveryAt"
                                ]
                            }
                        ]
                    })
                }
            },

            deliveryFailed: {

                field: "failedAt",

                match: {

                    status: "failed"
                }
            },

            deliveryCancelled: {

                field: "cancelledAt",

                match: {

                    status: "cancelled"
                }
            }
        },

        [

            "status",

            "expectedDeliveryAt"
        ],

        session
    )
}


// ==================== TRIP TRENDS ====================

const getTripTrends = async (

    companyId,

    period,

    asOf,

    session
) => {

    const validDistance = {

        $and: [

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

    return await aggregateDailyEvents(

        Trip,

        companyId,

        period,

        asOf,

        {

            tripCreated: {

                field: "createdAt"
            },

            tripStarted: {

                field: "startedAt"
            },

            tripCompleted: {

                field: "completedAt",

                match: {

                    status: "completed"
                },

                metrics: {

                    tripOnTime: countIf({

                        $and: [

                            isDate("$expectedEndAt"),

                            {

                                $lte: [

                                    "$completedAt",

                                    "$expectedEndAt"
                                ]
                            }
                        ]
                    }),

                    tripLate: countIf({

                        $and: [

                            isDate("$expectedEndAt"),

                            {

                                $gt: [

                                    "$completedAt",

                                    "$expectedEndAt"
                                ]
                            }
                        ]
                    }),

                    tripDistanceSamples:

                        countIf(validDistance),

                    tripDistanceKm: sumIf(

                        validDistance,

                        {

                            $subtract: [

                                "$endOdometerKm",

                                "$startOdometerKm"
                            ]
                        }
                    )
                }
            },

            tripFailed: {

                field: "failedAt",

                match: {

                    status: "failed"
                }
            },

            tripCancelled: {

                field: "cancelledAt",

                match: {

                    status: "cancelled"
                }
            }
        },

        [

            "status",

            "expectedEndAt",

            "startOdometerKm",

            "endOdometerKm"
        ],

        session
    )
}


// ==================== ALERT TRENDS ====================

const getAlertTrends = async (

    companyId,

    period,

    asOf,

    session
) => {

    return await aggregateDailyEvents(

        Alert,

        companyId,

        period,

        asOf,

        {

            alertCreated: {

                field: "createdAt"
            },

            alertAcknowledged: {

                field: "acknowledgedAt"
            },

            alertResolved: {

                field: "resolvedAt",

                match: {

                    status: "resolved"
                }
            }
        },

        ["status"],

        session
    )
}


// ==================== ROUTING TRENDS ====================

const getRoutingTrends = async (

    companyId,

    period,

    asOf,

    session
) => {

    return await aggregateDailyEvents(

        TripRoute,

        companyId,

        period,

        asOf,

        {

            routeVersionsSaved: {

                field: "createdAt",

                metrics: {

                    optimizedRouteVersionsSaved: countIf({

                        $eq: [

                            "$optimization.isOptimized",

                            true
                        ]
                    })
                }
            }
        },

        [

            "optimization.isOptimized"
        ],

        session
    )
}


// ==================== COMBINE DAILY EVENTS ====================

const combineDailyEvents = results => {

    const dailyMetrics = new Map()

    for (const result of results) {

        for (const rows of Object.values(result)) {

            for (const row of rows) {

                if (!dailyMetrics.has(row._id)) {

                    dailyMetrics.set(

                        row._id,

                        createMetrics()
                    )
                }

                addMetrics(

                    dailyMetrics.get(row._id),

                    row
                )
            }
        }
    }

    return dailyMetrics
}


// ==================== CALENDAR BUCKETS ====================

const getBucketStart = (date, granularity) => {

    const result = new Date(date.getTime())

    if (granularity === "week") {

        // Monday is the first day of the week.

        const daysSinceMonday =

            (result.getUTCDay() + 6) % 7

        result.setUTCDate(

            result.getUTCDate() - daysSinceMonday
        )
    }

    if (granularity === "month") {

        result.setUTCDate(1)
    }

    return result.toISOString().slice(0, 10)
}


// ==================== FORMAT METRICS ====================

const formatMetrics = metrics => ({

    deliveries: {

        created: metrics.deliveryCreated,

        delivered: metrics.deliveryDelivered,

        failed: metrics.deliveryFailed,

        cancelled: metrics.deliveryCancelled,

        successRatePercent: calculatePercentage(

            metrics.deliveryDelivered,

            metrics.deliveryDelivered +

            metrics.deliveryFailed
        ),

        onTime: metrics.deliveryOnTime,

        late: metrics.deliveryLate,

        unclassifiedDelivered:

            metrics.deliveryDelivered -

            metrics.deliveryOnTime -

            metrics.deliveryLate,

        onTimeRatePercent: calculatePercentage(

            metrics.deliveryOnTime,

            metrics.deliveryOnTime +

            metrics.deliveryLate
        )
    },

    trips: {

        created: metrics.tripCreated,

        started: metrics.tripStarted,

        completed: metrics.tripCompleted,

        failed: metrics.tripFailed,

        cancelled: metrics.tripCancelled,

        successRatePercent: calculatePercentage(

            metrics.tripCompleted,

            metrics.tripCompleted +

            metrics.tripFailed
        ),

        onTime: metrics.tripOnTime,

        late: metrics.tripLate,

        unclassifiedCompleted:

            metrics.tripCompleted -

            metrics.tripOnTime -

            metrics.tripLate,

        onTimeRatePercent: calculatePercentage(

            metrics.tripOnTime,

            metrics.tripOnTime +

            metrics.tripLate
        ),

        distance: {

            measuredCompletedTrips:

                metrics.tripDistanceSamples,

            totalKm: metrics.tripDistanceSamples

                ? roundTwoDecimals(metrics.tripDistanceKm)

                : null,

            averageKm: metrics.tripDistanceSamples

                ? roundTwoDecimals(

                    metrics.tripDistanceKm /

                    metrics.tripDistanceSamples
                )

                : null
        }
    },

    alerts: {

        created: metrics.alertCreated,

        acknowledged: metrics.alertAcknowledged,

        resolved: metrics.alertResolved
    },

    routes: {

        versionsSaved:

            metrics.routeVersionsSaved,

        optimizedVersionsSaved:

            metrics.optimizedRouteVersionsSaved
    }
})


// ==================== ZERO-FILLED TREND SERIES ====================

const buildTrendSeries = (

    period,

    granularity,

    dailyMetrics = new Map()
) => {

    const buckets = new Map()

    const totals = createMetrics()

    const firstDay = new Date(

        `${period.from}T00:00:00.000Z`
    )

    const lastDay = new Date(

        `${period.to}T00:00:00.000Z`
    )

    for (

        let timestamp = firstDay.getTime();

        timestamp <= lastDay.getTime();

        timestamp += DAY_MS

    ) {

        const day = new Date(timestamp)

        const dayLabel =

            day.toISOString().slice(0, 10)

        const bucketStart = getBucketStart(

            day,

            granularity
        )

        if (!buckets.has(bucketStart)) {

            buckets.set(bucketStart, {

                bucketStart,

                from: dayLabel,

                to: dayLabel,

                days: 0,

                metrics: createMetrics()
            })
        }

        const bucket = buckets.get(bucketStart)

        bucket.to = dayLabel

        bucket.days++

        const metrics = dailyMetrics.get(dayLabel)

        if (metrics) {

            addMetrics(

                bucket.metrics,

                metrics
            )

            addMetrics(

                totals,

                metrics
            )
        }
    }

    return {

        series: [...buckets.values()].map(bucket => ({

            bucketStart: bucket.bucketStart,

            from: bucket.from,

            to: bucket.to,

            days: bucket.days,

            ...formatMetrics(bucket.metrics)
        })),

        totals: formatMetrics(totals)
    }
}


// ==================== HISTORICAL TRENDS SERVICE ====================

const getHistoricalTrendsService = async (

    companyId,

    userId,

    query = {}
) => {

    validateQueryFields(query, [

        "from",

        "to",

        "granularity"
    ])

    const granularity =

        query.granularity === undefined

            ? "day"

            : query.granularity

    if (!GRANULARITIES.includes(granularity)) {

        throw createError(

            "Granularity must be day, week or month",

            400
        )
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

            const deliveryEvents = await getDeliveryTrends(

                companyId,

                period,

                asOf,

                session
            )

            const tripEvents = await getTripTrends(

                companyId,

                period,

                asOf,

                session
            )

            const alertEvents = await getAlertTrends(

                companyId,

                period,

                asOf,

                session
            )

            const routingEvents = await getRoutingTrends(

                companyId,

                period,

                asOf,

                session
            )

            const dailyMetrics = combineDailyEvents([

                deliveryEvents,

                tripEvents,

                alertEvents,

                routingEvents
            ])

            const trends = buildTrendSeries(

                period,

                granularity,

                dailyMetrics
            )

            return {

                companyId,

                companyName: company.name,

                generatedAt: asOf,

                timezone: TIMEZONE,

                granularity,

                period,

                dataThroughAt: new Date(

                    Math.min(

                        period.endExclusiveAt.getTime(),

                        asOf.getTime()
                    )
                ),

                bucketCount: trends.series.length,

                totals: trends.totals,

                series: trends.series
            }
        }
    )
}


// ==================== EXPORTS ====================

module.exports = {

    getHistoricalTrendsService,

    buildTrendSeries
}