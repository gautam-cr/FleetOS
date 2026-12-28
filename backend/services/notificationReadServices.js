const mongoose = require("mongoose")

const Notification = require("../models/notificationModel")

const createError = require("../utils/createError")

const {

    getNotificationAccessFilter

} = require("./notificationQueryServices")


// ==================== GET REMAINING UNREAD COUNT ====================

const countUnread = async accessFilter => {

    return Notification.countDocuments({

        $and: [

            accessFilter,

            {
                readAt: null
            }

        ]

    })
}


// ==================== MARK SINGLE NOTIFICATION AS READ ====================

const markNotificationAsReadService = async (
    companyId,
    userId,
    notificationId
) => {

    if (!mongoose.isObjectIdOrHexString(notificationId)) {

        throw createError(
            "Invalid notification ID",
            400
        )
    }

    const access = await getNotificationAccessFilter(

        companyId,

        userId

    )

    const ownershipFilter = {

        $and: [

            access.filter,

            {
                _id: notificationId
            }

        ]

    }

    // Update only if the notification is currently unread.

    let notification = await Notification.findOneAndUpdate(

        {

            $and: [

                ownershipFilter,

                {
                    readAt: null
                }

            ]

        },

        {

            $set: {

                readAt: new Date()

            }

        },

        {

            returnDocument: "after",

            runValidators: true

        }

    ).select("_id readAt").lean()

    const alreadyRead = !notification

    // If no update occurred, determine whether the
    // notification was already read or is inaccessible.

    if (!notification) {

        notification = await Notification.findOne(

            ownershipFilter

        ).select("_id readAt").lean()

        if (!notification) {

            throw createError(

                "Notification not found",

                404

            )
        }

        if (!notification.readAt) {

            throw createError(

                "Notification status changed, please retry",

                409

            )
        }
    }

    const unreadCount = await countUnread(
        access.filter
    )

    return {

        alreadyRead,

        notification: {

            _id: notification._id,

            isRead: true,

            readAt: notification.readAt

        },

        unreadCount

    }
}


// ==================== MARK ALL NOTIFICATIONS AS READ ====================

const markAllNotificationsAsReadService = async (
    companyId,
    userId
) => {

    const access = await getNotificationAccessFilter(

        companyId,

        userId

    )

    const readAt = new Date()

    const result = await Notification.updateMany(

        {

            $and: [

                access.filter,

                {
                    readAt: null
                }

            ]

        },

        {

            $set: {

                readAt

            }

        },

        {
            runValidators: true
        }

    )

    const unreadCount = await countUnread(

        access.filter

    )

    return {

        markedCount: result.modifiedCount,

        unreadCount

    }
}


module.exports = {

    markNotificationAsReadService,

    markAllNotificationsAsReadService

}