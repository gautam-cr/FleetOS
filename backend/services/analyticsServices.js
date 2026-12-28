const mongoose = require("mongoose")

const Company = require("../models/companyModel")
const User = require("../models/userModel")
const Driver = require("../models/driverModel")
const Vehicle = require("../models/vehicleModel")
const Delivery = require("../models/deliveryModel")
const Trip = require("../models/tripModel")
const Alert = require("../models/alertModel")

const createError = require("../utils/createError")


// ==================== CONSTANTS ====================

const MANAGEMENT_ROLES = [
    "company_admin",
    "dispatcher"
]

const USER_ROLES = [
    "company_admin",
    "dispatcher",
    "driver",
    "customer"
]

const DRIVER_STATUSES = [
    "available",
    "assigned",
    "on_trip",
    "off_duty",
    "unavailable"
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
    "cancelled",
    "failed"
]

const PENDING_DELIVERY_STATUSES = [
    "created",
    "assigned",
    "in_transit",
    "arrived"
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

const ALERT_SEVERITIES = [
    "low",
    "medium",
    "high",
    "critical"
]

const IST_OFFSET_MS = 330 * 60 * 1000

const DAY_MS = 24 * 60 * 60 * 1000


// ==================== OBJECT ID VALIDATION ====================

const toObjectId = value => {

    if (!mongoose.isObjectIdOrHexString(value)) {

        throw createError("Invalid account or company ID", 403)
    }

    return new mongoose.Types.ObjectId(value.toString())
}


// ==================== DATE UTILITIES ====================

const getTodayBounds = (asOf = new Date()) => {

    const localDate = new Date(
        asOf.getTime() + IST_OFFSET_MS
    )

    const midnight = Date.UTC(

        localDate.getUTCFullYear(),

        localDate.getUTCMonth(),

        localDate.getUTCDate()
    )

    const startAt = new Date(
        midnight - IST_OFFSET_MS
    )

    const endAt = new Date(
        startAt.getTime() + DAY_MS
    )

    return {

        startAt,

        endAt
    }
}


// ==================== BREAKDOWN HELPERS ====================

const createBreakdown = values => {

    return Object.fromEntries(

        [...values, "unknown"].map(
            value => [value, 0]
        )
    )
}


const addCount = (breakdown, key, count) => {

    const validKey = (
        typeof key === "string" &&
        Object.hasOwn(breakdown, key)
    )

        ? key
        : "unknown"

    breakdown[validKey] += count
}


const summarizeStatuses = (
    rows,
    statuses
) => {

    const byStatus = createBreakdown(statuses)

    let total = 0

    for (const row of rows) {

        total += row.count

        addCount(
            byStatus,
            row._id,
            row.count
        )
    }

    return {

        total,

        byStatus
    }
}


// ==================== ACTIVE RESOURCE SUMMARY ====================

const summarizeAvailability = (
    rows,
    statuses
) => {

    const activeByAvailability =
        createBreakdown(statuses)

    let total = 0

    let active = 0

    for (const row of rows) {

        total += row.count

        if (row._id.active === true) {

            active += row.count

            addCount(

                activeByAvailability,

                row._id.status,

                row.count
            )
        }
    }

    return {

        total,

        active,

        inactive: total - active,

        activeByAvailability
    }
}


// ==================== TODAY AGGREGATION CONDITION ====================

const isToday = (
    field,
    day,
    asOf
) => ({

    $and: [

        {
            $eq: [
                { $type: field },
                "date"
            ]
        },

        {
            $gte: [
                field,
                day.startAt
            ]
        },

        {
            $lt: [
                field,
                day.endAt
            ]
        },

        {
            $lte: [
                field,
                asOf
            ]
        }
    ]
})


// ==================== USER OVERVIEW ====================

const getUserOverview = async (
    companyId,
    session
) => {

    const rows = await User.aggregate([

        {
            $match: {
                companyId
            }
        },

        {
            $group: {

                _id: {

                    role: "$role",

                    active: {
                        $eq: ["$isActive", true]
                    }
                },

                count: {
                    $sum: 1
                }
            }
        }

    ]).session(session)

    const activeByRole = createBreakdown(USER_ROLES)

    let total = 0

    let active = 0

    for (const row of rows) {

        total += row.count

        if (row._id.active === true) {

            active += row.count

            addCount(
                activeByRole,
                row._id.role,
                row.count
            )
        }
    }

    return {

        total,

        active,

        inactive: total - active,

        activeByRole
    }
}


// ==================== DRIVER OVERVIEW ====================

const getDriverOverview = async (
    companyId,
    session
) => {

    const rows = await Driver.aggregate([

        {
            $match: {
                companyId
            }
        },

        {
            $lookup: {

                from: User.collection.name,

                let: {
                    driverUserId: "$userId"
                },

                pipeline: [

                    {
                        $match: {

                            companyId,

                            role: "driver",

                            isActive: true,

                            $expr: {

                                $eq: [
                                    "$_id",
                                    "$$driverUserId"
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

                as: "activeUser"
            }
        },

        {
            $group: {

                _id: {

                    active: {

                        $gt: [

                            {
                                $size: "$activeUser"
                            },

                            0
                        ]
                    },

                    status: "$availabilityStatus"
                },

                count: {
                    $sum: 1
                }
            }
        }

    ]).session(session)

    const result = summarizeAvailability(

        rows,

        DRIVER_STATUSES
    )

    return {

        totalProfiles: result.total,

        activeProfiles: result.active,

        inactiveOrUnlinkedProfiles: result.inactive,

        activeByAvailability:
            result.activeByAvailability
    }
}


// ==================== VEHICLE OVERVIEW ====================

const getVehicleOverview = async (
    companyId,
    session
) => {

    const rows = await Vehicle.aggregate([

        {
            $match: {
                companyId
            }
        },

        {
            $group: {

                _id: {

                    active: {
                        $eq: ["$isActive", true]
                    },

                    status: "$availabilityStatus"
                },

                count: {
                    $sum: 1
                }
            }
        }

    ]).session(session)

    return summarizeAvailability(

        rows,

        VEHICLE_STATUSES
    )
}


// ==================== DELIVERY OVERVIEW ====================

const getDeliveryOverview = async (
    companyId,
    day,
    asOf,
    session
) => {

    const rows = await Delivery.aggregate([

        {
            $match: {
                companyId
            }
        },

        {
            $group: {

                _id: "$status",

                count: {
                    $sum: 1
                },

                overdue: {

                    $sum: {

                        $cond: [

                            {
                                $and: [

                                    {
                                        $in: [

                                            "$status",

                                            PENDING_DELIVERY_STATUSES
                                        ]
                                    },

                                    {
                                        $eq: [

                                            {
                                                $type: "$expectedDeliveryAt"
                                            },

                                            "date"
                                        ]
                                    },

                                    {
                                        $lte: [
                                            "$expectedDeliveryAt",
                                            asOf
                                        ]
                                    }
                                ]
                            },

                            1,

                            0
                        ]
                    }
                },

                createdToday: {

                    $sum: {

                        $cond: [

                            isToday(
                                "$createdAt",
                                day,
                                asOf
                            ),

                            1,

                            0
                        ]
                    }
                },

                deliveredToday: {

                    $sum: {

                        $cond: [

                            {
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
                            },

                            1,

                            0
                        ]
                    }
                }
            }
        }

    ]).session(session)

    const result = summarizeStatuses(

        rows,

        DELIVERY_STATUSES
    )

    const pending = PENDING_DELIVERY_STATUSES.reduce(

        (total, status) =>
            total + result.byStatus[status],

        0
    )

    return {

        ...result,

        pending,

        overdue: rows.reduce(
            (total, row) => total + row.overdue,
            0
        ),

        createdToday: rows.reduce(
            (total, row) => total + row.createdToday,
            0
        ),

        deliveredToday: rows.reduce(
            (total, row) => total + row.deliveredToday,
            0
        )
    }
}


// ==================== TRIP OVERVIEW ====================

const getTripOverview = async (
    companyId,
    day,
    asOf,
    session
) => {

    const rows = await Trip.aggregate([

        {
            $match: {
                companyId
            }
        },

        {
            $group: {

                _id: "$status",

                count: {
                    $sum: 1
                },

                activeReservations: {

                    $sum: {

                        $cond: [

                            {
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

                                            [
                                                "assigned",
                                                "in_progress"
                                            ]
                                        ]
                                    }
                                ]
                            },

                            1,

                            0
                        ]
                    }
                },

                createdToday: {

                    $sum: {

                        $cond: [

                            isToday(
                                "$createdAt",
                                day,
                                asOf
                            ),

                            1,

                            0
                        ]
                    }
                },

                completedToday: {

                    $sum: {

                        $cond: [

                            {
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
                            },

                            1,

                            0
                        ]
                    }
                }
            }
        }

    ]).session(session)

    const result = summarizeStatuses(

        rows,

        TRIP_STATUSES
    )

    return {

        ...result,

        activeReservations: rows.reduce(
            (total, row) =>
                total + row.activeReservations,
            0
        ),

        createdToday: rows.reduce(
            (total, row) =>
                total + row.createdToday,
            0
        ),

        completedToday: rows.reduce(
            (total, row) =>
                total + row.completedToday,
            0
        )
    }
}


// ==================== ALERT OVERVIEW ====================

const getAlertOverview = async (
    companyId,
    session
) => {

    const rows = await Alert.aggregate([

        {
            $match: {
                companyId
            }
        },

        {
            $group: {

                _id: {

                    status: "$status",

                    severity: "$severity"
                },

                count: {
                    $sum: 1
                }
            }
        }

    ]).session(session)

    const byStatus = createBreakdown(
        ALERT_STATUSES
    )

    const activeBySeverity = createBreakdown(
        ALERT_SEVERITIES
    )

    let total = 0

    let unresolved = 0

    for (const row of rows) {

        total += row.count

        addCount(

            byStatus,

            row._id.status,

            row.count
        )

        if (
            ["open", "acknowledged"]
                .includes(row._id.status)
        ) {

            unresolved += row.count

            addCount(

                activeBySeverity,

                row._id.severity,

                row.count
            )
        }
    }

    return {

        total,

        byStatus,

        unresolved,

        activeBySeverity
    }
}


// ==================== DASHBOARD OVERVIEW ====================

const getDashboardOverviewService = async (
    companyId,
    userId,
    query = {}
) => {

    if (Object.keys(query).length > 0) {

        throw createError(
            "Dashboard overview does not accept query parameters",
            400
        )
    }

    const tenantId = toObjectId(companyId)

    const actorId = toObjectId(userId)

    const session = await mongoose.startSession()

    try {

        return await session.withTransaction(

            async () => {

                const asOf = new Date()

                const day = getTodayBounds(asOf)

                // Recheck management access inside transaction.

                const manager = await User.exists({

                    _id: actorId,

                    companyId: tenantId,

                    isActive: true,

                    role: {
                        $in: MANAGEMENT_ROLES
                    }

                }).session(session)

                if (!manager) {

                    throw createError("Access denied", 403)
                }

                const company = await Company.findOne({

                    _id: tenantId,

                    isActive: true

                })

                    .select("name")

                    .session(session)

                    .lean()

                if (!company) {

                    throw createError(
                        "Company is inactive",
                        403
                    )
                }

                // Sequential operations are intentional.
                // All metrics use the same database snapshot.

                const users = await getUserOverview(

                    tenantId,

                    session
                )

                const drivers = await getDriverOverview(

                    tenantId,

                    session
                )

                const vehicles = await getVehicleOverview(

                    tenantId,

                    session
                )

                const deliveries = await getDeliveryOverview(

                    tenantId,

                    day,

                    asOf,

                    session
                )

                const trips = await getTripOverview(

                    tenantId,

                    day,

                    asOf,

                    session
                )

                const alerts = await getAlertOverview(

                    tenantId,

                    session
                )

                return {

                    companyId: company._id,

                    companyName: company.name,

                    generatedAt: asOf,

                    timezone: "Asia/Kolkata",

                    today: {

                        startAt: day.startAt,

                        endExclusiveAt: day.endAt
                    },

                    users,

                    drivers,

                    vehicles,

                    deliveries,

                    trips,

                    alerts
                }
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


// ==================== EXPORTS ====================

module.exports = {

    getDashboardOverviewService,

    getTodayBounds
}