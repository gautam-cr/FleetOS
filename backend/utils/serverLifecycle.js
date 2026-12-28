// ==================== SHUTDOWN CONFIGURATION ====================

const getShutdownTimeout = (
    env = process.env
) => {

    const timeout = Number(

        env.SHUTDOWN_TIMEOUT_MS || 30000
    )

    if (

        !Number.isSafeInteger(timeout) ||

        timeout < 5000 ||

        timeout > 120000
    ) {

        throw new Error(
            "SHUTDOWN_TIMEOUT_MS must be between 5000 and 120000"
        )
    }

    return timeout
}


// ==================== HTTP SERVER CLEANUP ====================

const closeHttpServer = httpServer => {

    return new Promise((resolve, reject) => {

        httpServer.close(error => {

            if (

                error &&

                error.code !== "ERR_SERVER_NOT_RUNNING"
            ) {

                return reject(error)
            }

            resolve()
        })

        httpServer.closeIdleConnections?.()
    })
}


// ==================== SOCKET.IO CLEANUP ====================

const closeSocketServer = io => {

    if (!io) {

        return Promise.resolve()
    }

    return new Promise((resolve, reject) => {

        const result = io.close(error => {

            if (

                error &&

                error.code !== "ERR_SERVER_NOT_RUNNING"
            ) {

                return reject(error)
            }

            resolve()
        })

        if (typeof result?.catch === "function") {

            result.catch(reject)
        }
    })
}


// ==================== NETWORK CLEANUP ====================

const closeNetwork = async (
    httpServer,
    io
) => {

    // Stop accepting HTTP connections immediately.
    // Disconnect WebSocket clients as well.

    const results = await Promise.allSettled([

        closeHttpServer(httpServer),

        closeSocketServer(io)
    ])

    if (results.some(

        result => result.status === "rejected"
    )) {

        throw new Error(
            "Network shutdown failed"
        )
    }
}


// ==================== LIFECYCLE MANAGEMENT ====================

const createServerLifecycle = ({

    waitForStartup = async () => {},

    closeNetwork,

    stopWorkers,

    drainAuditWrites,

    disconnectDatabase,

    timeoutMs = 30000,

    logger = console

}) => {

    let state = "starting"

    let shutdownPromise = null

    const getState = () => state

    const isReady = () =>
        state === "ready"

    const isStopping = () =>

        [

            "draining",

            "stopped",

            "timed_out"

        ].includes(state)


    // ==================== MARK SERVER READY ====================

    const markReady = () => {

        if (state !== "starting") {

            return false
        }

        state = "ready"

        return true
    }


    // ==================== SHUTDOWN ====================

    const shutdown = reason => {

        if (shutdownPromise) {

            return shutdownPromise
        }

        state = "draining"

        shutdownPromise = (async () => {

            logger.log(
                `FleetOS shutdown started: ${reason}`
            )

            const errors = []

            let timeoutHandle


            // Execute each step without preventing
            // later cleanup if one operation fails.

            const runStep = async (
                name,
                operation
            ) => {

                try {

                    await operation()

                    logger.log(
                        `Shutdown step completed: ${name}`
                    )

                } catch {

                    errors.push(name)

                    logger.error(
                        `Shutdown step failed: ${name}`
                    )
                }
            }


            const cleanup = async () => {

                // Handle shutdown signals received
                // while the application is starting.

                await runStep(

                    "Startup synchronization",

                    waitForStartup
                )

                // Stop networking and background
                // processing concurrently.

                await Promise.all([

                    runStep(

                        "Network connections",

                        closeNetwork
                    ),

                    runStep(

                        "Background workers",

                        stopWorkers
                    )
                ])

                // Audit writes require MongoDB to
                // remain connected until they finish.

                await runStep(

                    "Pending audit writes",

                    drainAuditWrites
                )

                await runStep(

                    "MongoDB connection",

                    disconnectDatabase
                )

                return {

                    ok: errors.length === 0,

                    timedOut: false,

                    errors: [...errors]
                }
            }


            const deadline = new Promise(resolve => {

                timeoutHandle = setTimeout(() => {

                    resolve({

                        ok: false,

                        timedOut: true,

                        errors: [...errors]
                    })

                }, timeoutMs)
            })


            try {

                const result = await Promise.race([

                    cleanup(),

                    deadline
                ])

                state = result.timedOut

                    ? "timed_out"

                    : "stopped"

                return result

            } finally {

                clearTimeout(timeoutHandle)
            }

        })()

        return shutdownPromise
    }


    return {

        getState,

        isReady,

        isStopping,

        markReady,

        shutdown
    }
}


module.exports = {

    getShutdownTimeout,

    closeNetwork,

    createServerLifecycle
}