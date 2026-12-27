
const { Server } = require("socket.io")

const createError = require("../utils/createError")

const socketAuth = require("../middleware/socketAuth")

const {

    getAuthorizedRooms

} = require("../utils/socketRoomUtils")


let io = null


// ==================== INITIALIZE SOCKET SERVER ====================

const initializeSocket = httpServer => {

    if (io) {

        throw new Error(
            "Socket.IO is already initialized"
        )
    }

    io = new Server(httpServer, {

        cors: {

            origin:
                process.env.CLIENT_ORIGIN ||
                "http://localhost:5173",

            methods: ["GET", "POST"],

            credentials: true
        },

        pingInterval: 25000,

        pingTimeout: 20000,

        maxHttpBufferSize: 100000
    })


    // Authenticate incoming socket connections.

    io.use(socketAuth)


    // ==================== SOCKET CONNECTION ====================

    io.on("connection", async socket => {

        const user = socket.data.user

        let expirationTimer = null


        // Clean up when socket disconnects.

        socket.on("disconnect", reason => {

            if (expirationTimer) {

                clearTimeout(expirationTimer)
            }

            console.log(
                `Socket disconnected: ${socket.id} | ${reason}`
            )
        })


        try {

            const remainingTime =
                user.expiresAt - Date.now()

            if (remainingTime <= 0) {

                socket.disconnect(true)

                return
            }


            // Disconnect when access token expires.

            expirationTimer = setTimeout(() => {

                socket.emit("auth:expired", {

                    message: "Access token expired",

                    code: "TOKEN_EXPIRED"
                })

                socket.disconnect(true)

            }, remainingTime)


            // Assign server-authorized rooms.

            const rooms = getAuthorizedRooms(user)

            await socket.join(rooms)

            if (!socket.connected) {

                return
            }

            if (user.expiresAt <= Date.now()) {

                socket.disconnect(true)

                return
            }


            // Confirm successful authentication.

            socket.emit("socket:ready", {

                success: true,

                message: "Socket connected successfully",

                socketId: socket.id,

                user: {

                    userId: user.userId,

                    role: user.role,

                    companyId: user.companyId
                },

                rooms,

                expiresAt: new Date(
                    user.expiresAt
                ).toISOString()
            })


            console.log(

                `Socket connected: ${socket.id} | ` +
                `Role: ${user.role} | ` +
                `Company: ${user.companyId || "platform"}`
            )

        } catch (error) {

            console.error(
                "Socket initialization failed:",
                error.message
            )

            socket.disconnect(true)
        }
    })


    console.log(
        "Socket.IO initialized successfully"
    )

    return io
}


// ==================== GET SOCKET INSTANCE ====================

const getIO = () => {

    if (!io) {

        throw createError(
            "Socket.IO is not initialized",
            503
        )
    }

    return io
}


// ==================== EXPORT ====================

module.exports = {

    initializeSocket,

    getIO
}
