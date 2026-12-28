const mongoose = require("mongoose")

const Notification = require("../models/notificationModel")
const User = require("../models/userModel")
const Company = require("../models/companyModel")
const Driver = require("../models/driverModel")
const Trip = require("../models/tripModel")
const Delivery = require("../models/deliveryModel")

const createError = require("../utils/createError")

const {

    MANAGEMENT_ROLES,

    getNotificationPolicy

} = require("../utils/notificationPolicy")


// ==================== SUPPORTED NOTIFICATION TYPES ====================

const notificationTypes =
    Notification.schema.path("type").enumValues.filter(
        type => getNotificationPolicy(type)
    )

const getTypesForAudience = (
    audience,
    resourceType
) => {

    return notificationTypes.filter(type => {

        const policy = getNotificationPolicy(type)

        return (

            policy.audience === audience &&

            policy.resourceType === resourceType

        )
    })
}


// ==================== ACCESS FILTER ====================

const getNotificationAccessFilter = async (
    companyId,
    userId
) => {

    if (
        !mongoose.isObjectIdOrHexString(companyId) ||
        !mongoose.isObjectIdOrHexString(userId)
    ) {

        throw createError("Invalid account identity", 400)
    }

    const company = await Company.findOne({

        _id: companyId,

        isActive: true

    }).select("_id").lean()

    if (!company) {
        throw createError("Company is inactive", 403)
    }

    const user = await User.findOne({

        _id: userId,

        companyId: company._id,

        isActive: true

    }).select("_id role").lean()

    if (!user) {
        throw createError("Account is inactive or unavailable", 403)
    }

    const filter = {

        companyId: company._id,

        recipientId: user._id

    }


    // Company management.

    if (MANAGEMENT_ROLES.includes(user.role)) {

        filter.type = {
            $in: notificationTypes
        }

        return {
            filter,
            role: user.role
        }
    }


    // Driver: only notifications relating to owned resources.

    if (user.role === "driver") {

        const driver = await Driver.findOne({

            companyId: company._id,

            userId: user._id

        }).select("_id").lean()

        if (!driver) {

            filter._id = {
                $in: []
            }

            return {
                filter,
                role: user.role
            }
        }

        const tripIds = await Trip.distinct("_id", {

            companyId: company._id,

            driverId: driver._id

        })

        filter.$or = [

            {

                resourceType: "trip",

                resourceId: {
                    $in: tripIds
                },

                type: {
                    $in: getTypesForAudience("driver", "trip")
                }

            },

            {

                resourceType: "driver",

                resourceId: driver._id,

                type: {
                    $in: getTypesForAudience("driver", "driver")
                }

            }

        ]

        return {
            filter,
            role: user.role
        }
    }


    // Customer: only notifications for their own deliveries.

    if (user.role === "customer") {

        const deliveryIds = await Delivery.distinct("_id", {

            companyId: company._id,

            customerId: user._id

        })

        filter.resourceType = "delivery"

        filter.resourceId = {

            $in: deliveryIds

        }

        filter.type = {

            $in: getTypesForAudience("customer", "delivery")

        }

        return {
            filter,
            role: user.role
        }
    }

    throw createError(
        "Notification access denied",
        403
    )
}


// ==================== VALIDATE PAGINATION ====================

const parsePositiveInteger = (
    value,
    defaultValue,
    maximum,
    field
) => {

    if (value === undefined) {
        return defaultValue
    }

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

        throw createError(
            `${field} cannot exceed ${maximum}`,
            400
        )
    }

    return number
}


// ==================== VALIDATE QUERY PARAMETERS ====================

const validateQuery = query => {

    const allowedFields = [

        "page",
        "limit",
        "status",
        "type",
        "priority"

    ]

    for (const field of Object.keys(query)) {

        if (!allowedFields.includes(field)) {

            throw createError(

                `Unsupported notification filter: ${field}`,

                400

            )
        }
    }

    const page = parsePositiveInteger(
        query.page,
        1,
        10000,
        "page"
    )

    const limit = parsePositiveInteger(
        query.limit,
        20,
        100,
        "limit"
    )

    const status = query.status ?? "all"

    if (!["all", "read", "unread"].includes(status)) {

        throw createError(
            "Invalid notification status",
            400
        )
    }

    if (
        query.type !== undefined &&
        !notificationTypes.includes(query.type)
    ) {

        throw createError(
            "Invalid notification type",
            400
        )
    }

    if (
        query.priority !== undefined &&
        !["low", "normal", "high", "critical"].includes(
            query.priority
        )
    ) {

        throw createError(
            "Invalid notification priority",
            400
        )
    }

    return {

        page,
        limit,
        status,
        type: query.type,
        priority: query.priority

    }
}


// ==================== FORMAT NOTIFICATION ====================

const formatNotification = (
    notification,
    role
) => {

    const result = {

        _id: notification._id,

        type: notification.type,

        title: notification.title,

        message: notification.message,

        priority: notification.priority,

        resourceType: notification.resourceType,

        resourceId: notification.resourceId,

        isRead: Boolean(notification.readAt),

        readAt: notification.readAt || null,

        createdAt: notification.createdAt,

        updatedAt: notification.updatedAt

    }

    if (MANAGEMENT_ROLES.includes(role)) {

        result.alertId = notification.alertId || null

    }

    return result
}


// ==================== GET PERSONAL NOTIFICATIONS ====================

const getNotificationsService = async (
    companyId,
    userId,
    query = {}
) => {

    const {

        page,
        limit,
        status,
        type,
        priority

    } = validateQuery(query)

    const access = await getNotificationAccessFilter(

        companyId,

        userId

    )

    const requestedFilters = {}

    if (status === "unread") {

        requestedFilters.readAt = null

    }

    if (status === "read") {

        requestedFilters.readAt = {
            $ne: null
        }

    }

    if (type) {
        requestedFilters.type = type
    }

    if (priority) {
        requestedFilters.priority = priority
    }

    // Never overwrite security filters with client filters.

    const filter = {

        $and: [

            access.filter,

            requestedFilters

        ]

    }

    const skip = (page - 1) * limit

    const [notifications, totalNotifications] =
        await Promise.all([

            Notification.find(filter)

                .select(
                    "_id type title message priority resourceType resourceId alertId readAt createdAt updatedAt"
                )

                .sort({

                    createdAt: -1,

                    _id: -1

                })

                .skip(skip)

                .limit(limit)

                .lean(),

            Notification.countDocuments(filter)

        ])

    const totalPages = Math.ceil(

        totalNotifications / limit

    )

    return {

        count: notifications.length,

        notifications: notifications.map(item =>

            formatNotification(item, access.role)

        ),

        pagination: {

            currentPage: page,

            limit,

            totalNotifications,

            totalPages,

            hasNextPage: page < totalPages,

            hasPreviousPage: page > 1 && totalPages > 0

        }

    }
}


// ==================== GET UNREAD COUNT ====================

const getUnreadCountService = async (
    companyId,
    userId
) => {

    const access = await getNotificationAccessFilter(

        companyId,

        userId

    )

    const unreadCount = await Notification.countDocuments({

        $and: [

            access.filter,

            {
                readAt: null
            }

        ]

    })

    return {

        unreadCount

    }
}


module.exports = {

    getNotificationAccessFilter,

    getNotificationsService,

    getUnreadCountService

}