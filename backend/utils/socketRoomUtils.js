
// ==================== COMPANY ROOM ====================

const getCompanyRoom = companyId => {

    return `company:${companyId}`
}


// ==================== MANAGEMENT ROOM ====================

const getManagementRoom = companyId => {

    return `company:${companyId}:management`
}


// ==================== PRIVATE USER ROOM ====================

const getUserRoom = userId => {

    return `user:${userId}`
}


// ==================== ASSIGN SOCKET ROOMS ====================

const getAuthorizedRooms = user => {

    const rooms = [

        getUserRoom(user.userId)
    ]

    if (user.companyId) {

        rooms.push(
            getCompanyRoom(user.companyId)
        )

        if (
            user.role === "company_admin" ||
            user.role === "dispatcher"
        ) {

            rooms.push(
                getManagementRoom(user.companyId)
            )
        }
    }

    return rooms
}


// ==================== EXPORT ====================

module.exports = {

    getCompanyRoom,

    getManagementRoom,

    getUserRoom,

    getAuthorizedRooms
}
