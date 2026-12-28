const Notification = require("../models/notificationModel")

const { getIO } = require("../config/socket")

const {

    MANAGEMENT_ROLES

} = require("../utils/notificationPolicy")

const {

    getNotificationAccessFilter

} = require("./notificationQueryServices")


// ==================== ID COMPARISON ====================

const sameId = (first, second) => {

    return first != null &&

        second != null &&

        String(first) === String(second)
}


// ==================== SOCKET EXPIRY ====================

const isSocketTokenValid = identity => {

    const expiresAt = Number(identity?.expiresAt)

    return Number.isFinite(expiresAt) &&

        expiresAt > Date.now()
}


// ==================== FORMAT NOTIFICATION ====================

const formatNotification = (
    notification,
    role
) => {

    const result = {

        _id: String(notification._id),

        type: notification.type,

        title: notification.title,

        message: notification.message,

        priority: notification.priority,

        resourceType: notification.resourceType,

        resourceId: String(notification.resourceId),

        isRead: Boolean(notification.readAt),

        readAt: notification.readAt || null,

        createdAt: notification.createdAt,

        updatedAt: notification.updatedAt

    }

    if (MANAGEMENT_ROLES.includes(role)) {

        result.alertId = notification.alertId

            ? String(notification.alertId)

            : null

    }

    return result
}


// ==================== FIND RECIPIENT SOCKETS ====================

const getRecipientSockets = (
    io,
    companyId,
    recipientId
) => {

    const sockets = []

    for (const socket of io.sockets.sockets.values()) {

        const identity = socket.data.user

        if (
            !socket.connected ||
            !identity ||
            !sameId(identity.companyId, companyId) ||
            !sameId(identity.userId, recipientId)
        ) {

            continue
        }

        if (!isSocketTokenValid(identity)) {

            socket.disconnect(true)

            continue
        }

        sockets.push(socket)
    }

    return sockets
}


// ==================== BROADCAST NOTIFICATION ====================

const broadcastNotificationService = async (
    notificationId,
    changeType
) => {

    if (!["new", "read"].includes(changeType)) {

        return 0
    }

    const io = getIO()

    const reference = await Notification.findById(

        notificationId

    ).select("_id companyId recipientId").lean()

    if (!reference) {
        return 0
    }

    const sockets = getRecipientSockets(

        io,

        reference.companyId,

        reference.recipientId

    )

    // User may be offline. Notification remains stored.

    if (sockets.length === 0) {

        return 0
    }

    let access

    try {

        // Revalidate current company, account, role and
        // resource ownership before emitting private data.

        access = await getNotificationAccessFilter(

            reference.companyId,

            reference.recipientId

        )

    } catch (error) {

        if (error.statusCode === 403) {

            for (const socket of sockets) {

                socket.disconnect(true)

            }

            return 0
        }

        throw error
    }

    const notification = await Notification.findOne({

        $and: [

            access.filter,

            {
                _id: notificationId
            }

        ]

    }).lean()

    if (!notification) {
        return 0
    }

    if (
        changeType === "read" &&
        !notification.readAt
    ) {

        return 0
    }

    const unreadCount = await Notification.countDocuments({

        $and: [

            access.filter,

            {
                readAt: null
            }

        ]

    })

    const formattedNotification = formatNotification(

        notification,

        access.role

    )

    let recipientCount = 0

    for (const socket of sockets) {

        const identity = socket.data.user

        // Final connection and identity verification.

        if (
            !socket.connected ||
            !identity ||
            !isSocketTokenValid(identity) ||
            identity.role !== access.role ||
            !sameId(identity.companyId, reference.companyId) ||
            !sameId(identity.userId, reference.recipientId)
        ) {

            socket.disconnect(true)

            continue
        }

        const notificationId = String(notification._id)

        const emittedAt = new Date()

        if (changeType === "new") {

            socket.emit(

                "notification:new",

                {

                    notificationId,

                    notification: formattedNotification,

                    unreadCount,

                    emittedAt

                }

            )
        }

        if (changeType === "read") {

            socket.emit(

                "notification:read",

                {

                    notificationId,

                    isRead: true,

                    readAt: notification.readAt,

                    unreadCount,

                    emittedAt

                }

            )
        }

        socket.emit(

            "notification:unread-count",

            {

                notificationId,

                unreadCount,

                reason: changeType,

                emittedAt

            }

        )

        recipientCount++
    }

    return recipientCount
}


module.exports = {

    broadcastNotificationService

}