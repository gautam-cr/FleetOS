// ==================== READINESS CHECK ====================

const createReadinessCheck = ({

    isServerReady,

    isDatabaseConnected,

    pingDatabase,

    timeoutMs = 2000

}) => {

    let pendingPing = null

    const checkReadiness = async () => {

        if (

            !isServerReady() ||

            !isDatabaseConnected()
        ) {

            return false
        }

        // Concurrent health checks share one
        // database ping. This prevents probe requests
        // from repeatedly creating database operations.

        if (!pendingPing) {

            pendingPing = Promise.resolve()

                .then(() => pingDatabase())

                .then(

                    () => true,

                    () => false
                )

                .finally(() => {

                    pendingPing = null
                })
        }

        let timeoutHandle

        try {

            const deadline = new Promise(resolve => {

                timeoutHandle = setTimeout(

                    () => resolve(false),

                    timeoutMs
                )
            })

            const databaseHealthy =
                await Promise.race([

                    pendingPing,

                    deadline
                ])

            return (

                databaseHealthy &&

                isServerReady() &&

                isDatabaseConnected()
            )

        } finally {

            clearTimeout(timeoutHandle)
        }
    }

    return checkReadiness
}


module.exports = {

    createReadinessCheck
}