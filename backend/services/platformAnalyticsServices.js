const mongoose = require("mongoose")

const Company = require("../models/companyModel")
const User = require("../models/userModel")
const Driver = require("../models/driverModel")
const Vehicle = require("../models/vehicleModel")
const Delivery = require("../models/deliveryModel")
const Trip = require("../models/tripModel")
const Alert = require("../models/alertModel")

const createError = require("../utils/createError")

const {
    validateQueryFields
} = require("../utils/analyticsReportUtils")

const {
    getTodayBounds
} = require("./analyticsServices")


// ==================== CONSTANTS ====================

const TENANT_ROLES = [

    "company_admin",

    "dispatcher",

    "driver",

    "customer"
]

const VEHICLE_STATUSES = [

    "available",

    "assigned",

    "on_trip",

    "maintenance",

    "unavailable"
]

const DELIVERY_STATUSES = [

    "created",

    "assigned",

    "in_transit",

    "arrived",

    "delivered",

    "failed",

    "cancelled"
]

const TRIP_STATUSES = [

    "assigned",

    "in_progress",

    "completed",

    "cancelled",

    "failed"
]

const ALERT_STATUSES = [

    "open",

    "acknowledged",

    "resolved"
]

const PENDING_DELIVERY_STATUSES = [

    "created",

    "assigned",

    "in_transit",

    "arrived"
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


const isToday = (field, day, asOf) => ({

    $and: [

        isDate(field),

        { $gte: [field, day.startAt] },

        { $lt: [field, day.endAt] },

        { $lte: [field, asOf] }
    ]
})


const createStatusCounters = (

    prefix,

    statuses,

    field,

    extraCondition = null
) => {

    const counters = {}

    for (const status of statuses) {

        const equals = {

            $eq: [

                field,

                status
            ]
        }

        const condition = extraCondition

            ? {

                $and: [

                    equals,

                    extraCondition
                ]
            }

            : equals

        counters[`${prefix}_${status}`] =

            countIf(condition)
    }

    return counters
}


// ==================== DEFAULT METRICS ====================

const createMetrics = () => {

    const result = {

        usersTotal: 0,

        usersActive: 0,

        driversTotal: 0,

        driversActiveLinked: 0,

        vehiclesTotal: 0,

        vehiclesActive: 0,

        deliveriesTotal: 0,

        deliveriesOverdue: 0,

        deliveriesToday: 0,

        tripsTotal: 0,

        tripsActive: 0,

        tripsToday: 0,

        alertsTotal: 0,

        alertsCritical: 0
    }

    const definitions = [

        ["userRole", TENANT_ROLES],

        ["vehicleStatus", VEHICLE_STATUSES],

        ["deliveryStatus", DELIVERY_STATUSES],

        ["tripStatus", TRIP_STATUSES],

        ["alertStatus", ALERT_STATUSES]
    ]

    for (const [prefix, values] of definitions) {

        for (const value of values) {

            result[`${prefix}_${value}`] = 0
        }
    }

    return result
}


const addMetrics = (target, source = {}) => {

    for (const key of Object.keys(target)) {

        target[key] += source[key] || 0
    }

    return target
}


// ==================== SUPER ADMIN SNAPSHOT ====================

const runPlatformSnapshot = async (

    userId,

    callback
) => {

    if (!mongoose.isObjectIdOrHexString(userId)) {

        throw createError(

            "Invalid platform account",

            403
        )
    }

    const actorId = new mongoose.Types.ObjectId(

        userId.toString()
    )

    const session = await mongoose.startSession()

    try {

        return await session.withTransaction(

            async () => {

                // Recheck the current account inside the snapshot.

                const superAdmin = await User.exists({

                    _id: actorId,

                    role: "super_admin",

                    companyId: null,

                    isActive: true

                }).session(session)

                if (!superAdmin) {

                    throw createError(

                        "Super Admin access required",

                        403
                    )
                }

                const asOf = new Date()

                return await callback({

                    session,

                    asOf,

                    day: getTodayBounds(asOf)
                })
            },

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


// ==================== COMPANY METRIC AGGREGATION ====================

const aggregateCompanyMetrics = async (

    companyIds,

    day,

    asOf,

    session
) => {

    const metricsByCompany = new Map(

        companyIds.map(id => [

            id.toString(),

            createMetrics()
        ])
    )

    if (!companyIds.length) {

        return metricsByCompany
    }

    const companyFilter = {

        companyId: {

            $in: companyIds
        }
    }

    const saveResults = rows => {

        for (const row of rows) {

            const target = metricsByCompany.get(

                row._id.toString()
            )

            if (target) {

                addMetrics(target, row)
            }
        }
    }


// ==================== TENANT USER METRICS ====================

    const userRows = await User.aggregate([

        {

            $match: {

                ...companyFilter,

                role: {

                    $in: TENANT_ROLES
                }
            }
        },

        {

            $group: {

                _id: "$companyId",

                usersTotal: {

                    $sum: 1
                },

                usersActive: countIf({

                    $eq: ["$isActive", true]
                }),

                ...createStatusCounters(

                    "userRole",

                    TENANT_ROLES,

                    "$role"
                )
            }
        }

    ]).session(session)

    saveResults(userRows)


// ==================== DRIVER METRICS ====================

    const driverRows = await Driver.aggregate([

        {

            $match: companyFilter
        },

        {

            $lookup: {

                from: User.collection.name,

                let: {

                    driverUserId: "$userId",

                    tenantId: "$companyId"
                },

                pipeline: [

                    {

                        $match: {

                            role: "driver",

                            isActive: true,

                            $expr: {

                                $and: [

                                    {

                                        $eq: [

                                            "$_id",

                                            "$$driverUserId"
                                        ]
                                    },

                                    {

                                        $eq: [

                                            "$companyId",

                                            "$$tenantId"
                                        ]
                                    }
                                ]
                            }
                        }
                    },

                    {

                        $project: {

                            _id: 1
                        }
                    }
                ],

                as: "activeAccount"
            }
        },

        {

            $group: {

                _id: "$companyId",

                driversTotal: {

                    $sum: 1
                },

                driversActiveLinked: countIf({

                    $gt: [

                        {

                            $size: "$activeAccount"
                        },

                        0
                    ]
                })
            }
        }

    ]).session(session)

    saveResults(driverRows)


// ==================== VEHICLE METRICS ====================

    const vehicleRows = await Vehicle.aggregate([

        {

            $match: companyFilter
        },

        {

            $group: {

                _id: "$companyId",

                vehiclesTotal: {

                    $sum: 1
                },

                vehiclesActive: countIf({

                    $eq: ["$isActive", true]
                }),

                ...createStatusCounters(

                    "vehicleStatus",

                    VEHICLE_STATUSES,

                    "$availabilityStatus",

                    {

                        $eq: ["$isActive", true]
                    }
                )
            }
        }

    ]).session(session)

    saveResults(vehicleRows)


// ==================== DELIVERY METRICS ====================

    const deliveryRows = await Delivery.aggregate([

        {

            $match: companyFilter
        },

        {

            $group: {

                _id: "$companyId",

                deliveriesTotal: {

                    $sum: 1
                },

                deliveriesOverdue: countIf({

                    $and: [

                        {

                            $in: [

                                "$status",

                                PENDING_DELIVERY_STATUSES
                            ]
                        },

                        isDate("$expectedDeliveryAt"),

                        {

                            $lte: [

                                "$expectedDeliveryAt",

                                asOf
                            ]
                        }
                    ]
                }),

                deliveriesToday: countIf({

                    $and: [

                        {

                            $eq: [

                                "$status",

                                "delivered"
                            ]
                        },

                        isToday(

                            "$deliveredAt",

                            day,

                            asOf
                        )
                    ]
                }),

                ...createStatusCounters(

                    "deliveryStatus",

                    DELIVERY_STATUSES,

                    "$status"
                )
            }
        }

    ]).session(session)

    saveResults(deliveryRows)


// ==================== TRIP METRICS ====================

    const tripRows = await Trip.aggregate([

        {

            $match: companyFilter
        },

        {

            $group: {

                _id: "$companyId",

                tripsTotal: {

                    $sum: 1
                },

                tripsActive: countIf({

                    $and: [

                        {

                            $eq: ["$isActive", true]
                        },

                        {

                            $in: [

                                "$status",

                                [

                                    "assigned",

                                    "in_progress"
                                ]
                            ]
                        }
                    ]
                }),

                tripsToday: countIf({

                    $and: [

                        {

                            $eq: [

                                "$status",

                                "completed"
                            ]
                        },

                        isToday(

                            "$completedAt",

                            day,

                            asOf
                        )
                    ]
                }),

                ...createStatusCounters(

                    "tripStatus",

                    TRIP_STATUSES,

                    "$status"
                )
            }
        }

    ]).session(session)

    saveResults(tripRows)


// ==================== ALERT METRICS ====================

    const alertRows = await Alert.aggregate([

        {

            $match: companyFilter
        },

        {

            $group: {

                _id: "$companyId",

                alertsTotal: {

                    $sum: 1
                },

                alertsCritical: countIf({

                    $and: [

                        {

                            $in: [

                                "$status",

                                [

                                    "open",

                                    "acknowledged"
                                ]
                            ]
                        },

                        {

                            $eq: [

                                "$severity",

                                "critical"
                            ]
                        }
                    ]
                }),

                ...createStatusCounters(

                    "alertStatus",

                    ALERT_STATUSES,

                    "$status"
                )
            }
        }

    ]).session(session)

    saveResults(alertRows)

    return metricsByCompany
}


// ==================== FORMAT STATUS BREAKDOWN ====================

const formatBreakdown = (

    metrics,

    prefix,

    statuses,

    total
) => {

    const result = {}

    let classified = 0

    for (const status of statuses) {

        const count =

            metrics[`${prefix}_${status}`] || 0

        result[status] = count

        classified += count
    }

    result.unknown = total - classified

    return result
}


// ==================== FORMAT COMPANY METRICS ====================

const formatMetrics = metrics => {

    const deliveryStatuses = formatBreakdown(

        metrics,

        "deliveryStatus",

        DELIVERY_STATUSES,

        metrics.deliveriesTotal
    )

    const tripStatuses = formatBreakdown(

        metrics,

        "tripStatus",

        TRIP_STATUSES,

        metrics.tripsTotal
    )

    const alertStatuses = formatBreakdown(

        metrics,

        "alertStatus",

        ALERT_STATUSES,

        metrics.alertsTotal
    )

    return {

        users: {

            total: metrics.usersTotal,

            activeAccountFlags:

                metrics.usersActive,

            inactiveAccountFlags:

                metrics.usersTotal -

                metrics.usersActive,

            byRole: formatBreakdown(

                metrics,

                "userRole",

                TENANT_ROLES,

                metrics.usersTotal
            )
        },

        drivers: {

            totalProfiles:

                metrics.driversTotal,

            activeLinkedProfiles:

                metrics.driversActiveLinked,

            inactiveOrUnlinkedProfiles:

                metrics.driversTotal -

                metrics.driversActiveLinked
        },

        vehicles: {

            total: metrics.vehiclesTotal,

            active: metrics.vehiclesActive,

            inactive:

                metrics.vehiclesTotal -

                metrics.vehiclesActive,

            activeByAvailability: formatBreakdown(

                metrics,

                "vehicleStatus",

                VEHICLE_STATUSES,

                metrics.vehiclesActive
            )
        },

        deliveries: {

            total:

                metrics.deliveriesTotal,

            byStatus:

                deliveryStatuses,

            pending:

                PENDING_DELIVERY_STATUSES.reduce(

                    (sum, status) =>

                        sum + deliveryStatuses[status],

                    0
                ),

            overdue:

                metrics.deliveriesOverdue,

            deliveredToday:

                metrics.deliveriesToday
        },

        trips: {

            total:

                metrics.tripsTotal,

            byStatus:

                tripStatuses,

            activeReservations:

                metrics.tripsActive,

            completedToday:

                metrics.tripsToday
        },

        alerts: {

            total:

                metrics.alertsTotal,

            byStatus:

                alertStatuses,

            unresolved:

                alertStatuses.open +

                alertStatuses.acknowledged,

            criticalUnresolved:

                metrics.alertsCritical
        }
    }
}


// ==================== COMPANY SUMMARY ====================

const formatCompanySummary = (company, metrics) => ({

    companyId: company._id,

    name: company.name,

    city: company.city,

    state: company.state,

    isActive: company.isActive === true,

    enabledAccounts: company.isActive === true

        ? metrics.usersActive

        : 0,

    metrics: formatMetrics(metrics)
})


// ==================== PLATFORM OVERVIEW ====================

const getPlatformOverviewService = async (

    userId,

    query = {}
) => {

    validateQueryFields(query, [])

    return await runPlatformSnapshot(

        userId,

        async ({

            session,

            asOf,

            day
        }) => {

            const companies = await Company.find({})

                .select("isActive")

                .session(session)

                .lean()

            const metricMap = await aggregateCompanyMetrics(

                companies.map(company => company._id),

                day,

                asOf,

                session
            )

            const totals = createMetrics()

            let activeCompanies = 0

            let enabledTenantAccounts = 0

            let blockedByCompany = 0

            for (const company of companies) {

                const metrics = metricMap.get(

                    company._id.toString()
                )

                addMetrics(totals, metrics)

                if (company.isActive === true) {

                    activeCompanies++

                    enabledTenantAccounts +=

                        metrics.usersActive

                } else {

                    blockedByCompany +=

                        metrics.usersActive
                }
            }

            const [platformAdmins] = await User.aggregate([

                {

                    $match: {

                        role: "super_admin",

                        companyId: null
                    }
                },

                {

                    $group: {

                        _id: null,

                        total: {

                            $sum: 1
                        },

                        active: countIf({

                            $eq: [

                                "$isActive",

                                true
                            ]
                        })
                    }
                }

            ]).session(session)

            const adminTotal =

                platformAdmins?.total || 0

            const adminActive =

                platformAdmins?.active || 0

            return {

                generatedAt: asOf,

                timezone: "Asia/Kolkata",

                scope: "all_registered_companies",

                today: {

                    startAt: day.startAt,

                    endExclusiveAt: day.endAt
                },

                companies: {

                    total: companies.length,

                    active: activeCompanies,

                    inactive:

                        companies.length -

                        activeCompanies
                },

                platformAdministrators: {

                    total: adminTotal,

                    active: adminActive,

                    inactive:

                        adminTotal - adminActive
                },

                accountAccess: {

                    enabledTenantAccounts,

                    activeAccountFlagsInInactiveCompanies:

                        blockedByCompany
                },

                metrics: formatMetrics(totals)
            }
        }
    )
}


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


const escapeRegex = value =>

    value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")


// ==================== GET ALL COMPANY ANALYTICS ====================

const getPlatformCompaniesService = async (

    userId,

    query = {}
) => {

    validateQueryFields(query, [

        "status",

        "search",

        "page",

        "limit"
    ])

    const status = query.status === undefined

        ? "all"

        : query.status

    if (!["all", "active", "inactive"].includes(status)) {

        throw createError(

            "Invalid company status",

            400
        )
    }

    const filter = {}

    if (status === "active") {

        filter.isActive = true
    }

    if (status === "inactive") {

        filter.isActive = {

            $ne: true
        }
    }

    if (query.search !== undefined) {

        if (

            typeof query.search !== "string" ||

            !query.search.trim() ||

            query.search.length > 100

        ) {

            throw createError(

                "Invalid search value",

                400
            )
        }

        const search = escapeRegex(

            query.search.trim()
        )

        filter.$or = [

            {

                name: {

                    $regex: search,

                    $options: "i"
                }
            },

            {

                city: {

                    $regex: search,

                    $options: "i"
                }
            },

            {

                state: {

                    $regex: search,

                    $options: "i"
                }
            }
        ]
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

    return await runPlatformSnapshot(

        userId,

        async ({

            session,

            asOf,

            day
        }) => {

            const totalCompanies =

                await Company.countDocuments(filter)

                    .session(session)

            const companies = await Company.find(filter)

                .select("name city state isActive")

                .sort({

                    name: 1,

                    _id: 1
                })

                .skip((page - 1) * limit)

                .limit(limit)

                .session(session)

                .lean()

            // Aggregate only companies belonging to this page.

            const metricMap = await aggregateCompanyMetrics(

                companies.map(company => company._id),

                day,

                asOf,

                session
            )

            const totalPages = Math.ceil(

                totalCompanies / limit
            )

            return {

                generatedAt: asOf,

                timezone: "Asia/Kolkata",

                filters: {

                    status,

                    search: query.search?.trim() || null
                },

                companies: companies.map(company =>

                    formatCompanySummary(

                        company,

                        metricMap.get(company._id.toString())
                    )
                ),

                pagination: {

                    currentPage: page,

                    limit,

                    totalCompanies,

                    totalPages,

                    hasNextPage: page < totalPages,

                    hasPreviousPage: page > 1
                }
            }
        }
    )
}


// ==================== INDIVIDUAL COMPANY ANALYTICS ====================

const getPlatformCompanyService = async (

    userId,

    id,

    query = {}
) => {

    validateQueryFields(query, [])

    if (!mongoose.isObjectIdOrHexString(id)) {

        throw createError(

            "Invalid company ID",

            400
        )
    }

    return await runPlatformSnapshot(

        userId,

        async ({

            session,

            asOf,

            day
        }) => {

            const company = await Company.findById(id)

                .select("name city state isActive")

                .session(session)

                .lean()

            if (!company) {

                throw createError(

                    "Company not found",

                    404
                )
            }

            const metricMap = await aggregateCompanyMetrics(

                [company._id],

                day,

                asOf,

                session
            )

            return {

                generatedAt: asOf,

                timezone: "Asia/Kolkata",

                company: formatCompanySummary(

                    company,

                    metricMap.get(company._id.toString())
                )
            }
        }
    )
}


// ==================== EXPORTS ====================

module.exports = {

    getPlatformOverviewService,

    getPlatformCompaniesService,

    getPlatformCompanyService
}