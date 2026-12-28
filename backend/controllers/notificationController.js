const {

    getNotificationsService,

    getUnreadCountService

} = require("../services/notificationQueryServices")

const {

    markNotificationAsReadService,

    markAllNotificationsAsReadService

} = require("../services/notificationReadServices")

const createError = require("../utils/createError")


// ==================== VALIDATE EMPTY REQUEST ====================

const validateReadRequest = req => {

    if (Object.keys(req.query).length > 0) {

        throw createError(

            "Read operations do not accept query filters",

            400

        )
    }

    if (

        req.body !== undefined &&

        (

            !req.body ||

            typeof req.body !== "object" ||

            Array.isArray(req.body) ||

            Object.keys(req.body).length > 0

        )

    ) {

        throw createError(

            "Read operations do not accept request body fields",

            400

        )
    }
}


// ==================== GET NOTIFICATIONS ====================

const getNotifications = async (req, res) => {

    const result = await getNotificationsService(

        req.companyId,

        req.user.userId,

        req.query

    )

    res.status(200).json({

        success: true,

        message: "Notifications retrieved successfully",

        ...result

    })
}


// ==================== GET UNREAD COUNT ====================

const getUnreadCount = async (req, res) => {

    if (Object.keys(req.query).length > 0) {

        throw createError(

            "Unread count does not accept query filters",

            400

        )
    }

    const result = await getUnreadCountService(

        req.companyId,

        req.user.userId

    )

    res.status(200).json({

        success: true,

        message: "Unread notification count retrieved successfully",

        ...result

    })
}


// ==================== MARK ONE AS READ ====================

const markNotificationAsRead = async (req, res) => {

    validateReadRequest(req)

    const result = await markNotificationAsReadService(

        req.companyId,

        req.user.userId,

        req.params.id

    )

    res.status(200).json({

        success: true,

        message: result.alreadyRead

            ? "Notification already marked as read"

            : "Notification marked as read",

        ...result

    })
}


// ==================== MARK ALL AS READ ====================

const markAllNotificationsAsRead = async (req, res) => {

    validateReadRequest(req)

    const result = await markAllNotificationsAsReadService(

        req.companyId,

        req.user.userId

    )

    res.status(200).json({

        success: true,

        message: result.markedCount > 0

            ? "All accessible unread notifications marked as read"

            : "No unread notifications",

        ...result

    })
}


module.exports = {

    getNotifications,

    getUnreadCount,

    markNotificationAsRead,

    markAllNotificationsAsRead

}