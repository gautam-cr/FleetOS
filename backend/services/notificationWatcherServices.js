const mongoose = require("mongoose")

const Notification = require("../models/notificationModel")

const { getIO } = require("../config/socket")

const {

    broadcastNotificationService

} = require("./notificationBroadcastServices")


let running = false

let activeStream = null

let worker = null

let resumeToken = null


const sleep = ms => new Promise(

    resolve => setTimeout(resolve, ms)

)


// ==================== CHANGE STREAM PIPELINE ====================

const pipeline = [

    {

        $match: {

            $or: [

                {

                    operationType: "insert"

                },

                {

                    operationType: "update",

                    "updateDescription.updatedFields.readAt": {

                        $type: "date"

                    }

                }

            ]

        }

    }

]


// ==================== PROCESS DATABASE CHANGE ====================

const processChange = async change => {

    const notificationId = change.documentKey?._id

    if (!notificationId) {

        return
    }

    if (change.operationType === "insert") {

        await broadcastNotificationService(

            notificationId,

            "new"

        )
    }

    if (change.operationType === "update") {

        await broadcastNotificationService(

            notificationId,

            "read"

        )
    }
}


// ==================== WATCHER LOOP ====================

const runWatcher = async () => {

    while (running) {

        let ready = false

        try {

            const collection = mongoose.connection.db.collection(

                Notification.collection.name

            )

            const options = {

                maxAwaitTimeMS: 1000

            }

            if (resumeToken) {

                options.resumeAfter = resumeToken

            }

            activeStream = collection.watch(

                pipeline,

                options

            )

            while (running) {

                const change = await activeStream.tryNext()

                if (!ready) {

                    console.log(

                        "Notification change stream ready"

                    )

                    ready = true

                }

                if (!change) {

                    await sleep(100)

                    continue
                }

                try {

                    await processChange(change)

                } catch (error) {

                    console.error(

                        "Notification broadcasting failed:",

                        error.message

                    )
                }

                // Save the last processed event position
                // for reconnection within this process.

                resumeToken = change._id
            }

        } catch (error) {

            if (running) {

                console.error(

                    "Notification watcher error:",

                    error.message

                )

                // If MongoDB no longer retains the required
                // change history, resume from new changes.

                if (

                    error.code === 286 ||

                    error.codeName === "ChangeStreamHistoryLost"

                ) {

                    resumeToken = null

                    console.warn(

                        "Notification change history unavailable. REST synchronization required."

                    )
                }
            }

        } finally {

            if (activeStream) {

                try {

                    await activeStream.close()

                } catch (error) {

                    console.error(

                        "Notification stream close failed:",

                        error.message

                    )
                }

                activeStream = null
            }
        }

        if (running) {

            console.log(

                "Reconnecting notification watcher..."

            )

            await sleep(2000)
        }
    }
}


// ==================== START WATCHER ====================

const startNotificationWatcher = () => {

    if (worker) {
        return
    }

    if (mongoose.connection.readyState !== 1) {

        throw new Error(

            "MongoDB must be connected before starting notification watcher"

        )
    }

    // Ensure Socket.IO is initialized.

    getIO()

    running = true

    worker = runWatcher()

        .catch(error => {

            console.error(

                "Notification watcher stopped:",

                error.message

            )
        })

        .finally(() => {

            running = false

            worker = null

        })
}


// ==================== STOP WATCHER ====================

const stopNotificationWatcher = async () => {

    running = false

    if (activeStream) {

        await activeStream.close().catch(() => {})

    }

    if (worker) {

        await worker

    }
}


module.exports = {

    startNotificationWatcher,

    stopNotificationWatcher

}