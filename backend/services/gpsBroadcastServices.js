
const { getIO } = require("../config/socket")

const User = require("../models/userModel")
const Company = require("../models/companyModel")
const Trip = require("../models/tripModel")

const {
    getManagementRoom,
    getUserRoom
} = require("../utils/socketRoomUtils")

const {
    getPrivateTrackingRecipients
} = require("./privateTrackingServices")

const {
    getTrackingReliability
} = require("../utils/trackingReliabilityUtils")

const managementRoles = [
    "company_admin",
    "dispatcher"
]


// ==================== FORMAT MANAGEMENT EVENT ====================

const formatGPSEvent = gpsLocation => {

    const [longitude, latitude] =
        gpsLocation.location.coordinates

    return {

        gpsLocationId: String(gpsLocation._id),

        companyId: String(gpsLocation.companyId),

        driverId: String(gpsLocation.driverId),

        vehicleId: String(gpsLocation.vehicleId),

        tripId: String(gpsLocation.tripId),

        latitude,

        longitude,

        speedKmph: gpsLocation.speedKmph,

        heading: gpsLocation.heading,

        accuracyMeters: gpsLocation.accuracyMeters,

        altitudeMeters: gpsLocation.altitudeMeters,

        recordedAt: gpsLocation.recordedAt,

        receivedAt: gpsLocation.receivedAt,

        source: gpsLocation.source
    }
}


// ==================== REVOKE SOCKET ACCESS ====================

const revokeSocketAccess = (socket, message) => {

    socket.emit("auth:revoked", {

        code: "ACCESS_REVOKED",

        message
    })

    socket.disconnect(true)
}


// ==================== AUTHORIZED ROOM EMISSION ====================

const emitToAuthorizedRoom = async ({
    io,
    room,
    companyId,
    allowedRoles,
    expectedUserId,
    event,
    payload
}) => {

    const sockets = await io.in(room).fetchSockets()

    if (sockets.length === 0) return 0

    const company = await Company.findOne({

        _id: companyId,

        isActive: true

    }).select("_id").lean()

    if (!company) {

        for (const socket of sockets) {

            revokeSocketAccess(
                socket,
                "Company account is unavailable"
            )
        }

        return 0
    }


    // Validate socket identity.

    const eligibleSockets = []

    for (const socket of sockets) {

        const identity = socket.data.user

        if (
            !identity ||
            !identity.userId ||
            identity.companyId !== companyId ||
            !allowedRoles.includes(identity.role) ||
            !Number.isFinite(identity.expiresAt) ||
            identity.expiresAt <= Date.now() ||
            (
                expectedUserId &&
                identity.userId !== expectedUserId
            )
        ) {

            revokeSocketAccess(
                socket,
                "Socket authorization is no longer valid"
            )

            continue
        }

        eligibleSockets.push(socket)
    }

    if (eligibleSockets.length === 0) return 0


    // Revalidate current account permissions.

    const userIds = [

        ...new Set(

            eligibleSockets.map(
                socket => socket.data.user.userId
            )
        )
    ]

    const users = await User.find({

        _id: {
            $in: userIds
        },

        companyId,

        isActive: true,

        role: {
            $in: allowedRoles
        }

    }).select(
        "_id companyId role isActive"
    ).lean()

    const authorizedUsers = new Map(

        users.map(user => [

            String(user._id),

            user
        ])
    )


    let deliveredTo = 0

    for (const socket of eligibleSockets) {

        const identity = socket.data.user

        const currentUser = authorizedUsers.get(
            identity.userId
        )

        if (
            !currentUser ||
            currentUser.role !== identity.role ||
            String(currentUser.companyId) !== companyId ||
            identity.expiresAt <= Date.now()
        ) {

            revokeSocketAccess(
                socket,
                "User permissions are no longer valid"
            )

            continue
        }

        const activeSocket =
            io.sockets.sockets.get(socket.id)

        if (
            !activeSocket ||
            !activeSocket.connected ||
            !activeSocket.rooms.has(room)
        ) {

            continue
        }


        // Evaluate GPS freshness immediately
        // before emitting the event.

        const tracking = getTrackingReliability(
            payload,
            true
        )

        if (
            tracking.trackingStatus === "stale" ||
            tracking.trackingStatus === "no_data"
        ) {

            continue
        }


        activeSocket.emit(event, {

            ...payload,

            tracking
        })

        deliveredTo++
    }

    return deliveredTo
}


// ==================== MANAGEMENT GPS BROADCAST ====================

const broadcastManagementGPS = async (
    io,
    gpsLocation
) => {

    const companyId = String(
        gpsLocation.companyId
    )

    const activeTrip = await Trip.findOne({

        _id: gpsLocation.tripId,

        companyId,

        driverId: gpsLocation.driverId,

        vehicleId: gpsLocation.vehicleId,

        status: "in_progress",

        isActive: true

    }).select("_id startedAt").lean()

    if (
        !activeTrip ||
        !activeTrip.startedAt ||
        new Date(gpsLocation.recordedAt) <
        new Date(activeTrip.startedAt)
    ) {

        return 0
    }

    return emitToAuthorizedRoom({

        io,

        room: getManagementRoom(companyId),

        companyId,

        allowedRoles: managementRoles,

        event: "gps:location",

        payload: formatGPSEvent(gpsLocation)
    })
}


// ==================== PRIVATE GPS BROADCAST ====================

const broadcastPrivateGPS = async (
    io,
    gpsLocation
) => {

    const companyId = String(
        gpsLocation.companyId
    )

    const recipients =
        await getPrivateTrackingRecipients(
            gpsLocation
        )

    let deliveredTo = 0

    for (const recipient of recipients) {

        deliveredTo += await emitToAuthorizedRoom({

            io,

            room: getUserRoom(recipient.userId),

            companyId,

            allowedRoles: [recipient.role],

            expectedUserId: recipient.userId,

            event: recipient.event,

            payload: recipient.payload
        })
    }

    return deliveredTo
}


// ==================== BROADCAST GPS LOCATION ====================

const broadcastGPSLocationService = async gpsLocation => {

    const tracking = getTrackingReliability(
        gpsLocation,
        true
    )


    // Preserve stale GPS records in MongoDB,
    // but do not broadcast them as live updates.

    if (
        tracking.trackingStatus === "stale" ||
        tracking.trackingStatus === "no_data"
    ) {

        return {

            deliveredTo: 0,

            managementDeliveredTo: 0,

            privateDeliveredTo: 0,

            skipped: true,

            reason: "GPS location is outdated"
        }
    }

    const io = getIO()

    const results = await Promise.allSettled([

        broadcastManagementGPS(
            io,
            gpsLocation
        ),

        broadcastPrivateGPS(
            io,
            gpsLocation
        )
    ])

    for (const result of results) {

        if (result.status === "rejected") {

            console.error(

                "GPS broadcast failed:",

                result.reason?.message
            )
        }
    }

    const managementDeliveredTo =

        results[0].status === "fulfilled"

            ? results[0].value

            : 0

    const privateDeliveredTo =

        results[1].status === "fulfilled"

            ? results[1].value

            : 0

    return {

        deliveredTo:
            managementDeliveredTo +
            privateDeliveredTo,

        managementDeliveredTo,

        privateDeliveredTo,

        skipped: false
    }
}


// ==================== EXPORT ====================

module.exports = {

    broadcastGPSLocationService
}
