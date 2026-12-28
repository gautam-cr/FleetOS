require("dotenv").config()

const mongoose = require("mongoose")

const assert = require("node:assert/strict")

const jwt = require("jsonwebtoken")

const readline = require("node:readline/promises")

const Alert = require("../models/alertModel")

const Notification = require("../models/notificationModel")

const RouteEvent = require("../models/routeEventModel")

const TripRoute = require("../models/tripRouteModel")

const User = require("../models/userModel")

const {

    processRouteEventService

} = require("../services/operationalAlertServices")


const SERVER = "http://localhost:5000"

const COMPANY_ID = "6b104797ecddcf8752e36ca4"

const TRIP_ID = "6b30fe8e066729447ea10b35"


const rl = readline.createInterface({

    input: process.stdin,

    output: process.stdout

})

const sleep = ms => new Promise(

    resolve => setTimeout(resolve, ms)

)


// ==================== SUBMIT GPS READINGS ====================

const sendGroup = async (
    token,
    latitude,
    longitude
) => {

    const ids = []

    for (let i = 0; i < 3; i++) {

        const response = await fetch(

            `${SERVER}/api/gps/location`,

            {

                method: "POST",

                headers: {

                    "Content-Type": "application/json",

                    Authorization: `Bearer ${token}`

                },

                body: JSON.stringify({

                    latitude,

                    longitude,

                    accuracyMeters: 5,

                    recordedAt: new Date().toISOString()

                }),

                signal: AbortSignal.timeout(15000)

            }

        )

        const result = await response.json()

        assert.equal(

            response.status,

            201,

            JSON.stringify(result)

        )

        assert.equal(

            String(result.gpsLocation.tripId),

            TRIP_ID

        )

        ids.push(

            String(result.gpsLocation._id)

        )

        console.log(

            `GPS recorded: ${latitude}, ${longitude}`

        )

        await sleep(2000)
    }

    return ids
}


// ==================== WAIT FOR PROCESSED EVENT ====================

const waitForEvent = async (
    gpsIds,
    eventType,
    outcome
) => {

    const deadline = Date.now() + 20000

    while (Date.now() < deadline) {

        const event = await RouteEvent.findOne({

            companyId: COMPANY_ID,

            tripId: TRIP_ID,

            gpsLocationId: {
                $in: gpsIds
            },

            eventType,

            operationalOutcome: outcome

        }).lean()

        if (event) {

            return event

        }

        await sleep(300)
    }

    throw new Error(

        `Expected operational outcome not received: ${outcome}`

    )
}


// ==================== MAIN TEST ====================

const main = async () => {

    try {

        const token = (

            await rl.question(

                "Driver A access token: "

            )

        ).trim().replace(/^Bearer\s+/i, "")

        const decoded = jwt.decode(token)

        assert.ok(decoded)

        assert.equal(decoded.role, "driver")

        assert.equal(

            String(decoded.companyId),

            COMPANY_ID

        )

        await mongoose.connect(

            process.env.CONNECTION_STRING

        )

        assert.equal(

            mongoose.connection.name,

            "FleetOs"

        )

        const route = await TripRoute.findOne({

            companyId: COMPANY_ID,

            tripId: TRIP_ID,

            isCurrent: true

        }).lean()

        assert.ok(

            route,

            "Current Trip E route not found"

        )

        const deduplicationKey =

            `route_deviation:trip:${TRIP_ID}:v${route.version}`

        const expectedRecipients = await User.countDocuments({

            companyId: COMPANY_ID,

            isActive: true,

            role: {

                $in: [

                    "company_admin",

                    "dispatcher"

                ]

            }

        })

        assert.ok(expectedRecipients > 0)


        // Establish a fresh on-route baseline.

        console.log("\nEstablishing on-route baseline...")

        await sendGroup(

            token,

            10.1076,

            76.3516

        )

        await sleep(3000)

        const existingOpenAlert = await Alert.exists({

            companyId: COMPANY_ID,

            deduplicationKey,

            status: {

                $in: ["open", "acknowledged"]

            }

        })

        assert.ok(

            !existingOpenAlert,

            "An unresolved route deviation alert already exists"

        )


        // ==================== TEST 1: AUTOMATIC ALERT CREATION ====================

        console.log("\nTriggering route deviation...")

        const deviationGPS = await sendGroup(

            token,

            10.2,

            76.45

        )

        const deviation = await waitForEvent(

            deviationGPS,

            "route_deviation",

            "alert_opened"

        )

        const alert = await Alert.findById(

            deviation.operationalAlertId

        ).lean()

        assert.ok(alert)

        assert.equal(alert.status, "open")

        assert.equal(alert.severity, "high")

        assert.equal(alert.type, "route_deviation")

        console.log(

            "[PASS] Operational deviation alert opened"

        )

        console.log(

            "Alert ID:",

            String(alert._id)

        )


        // ==================== TEST 2: MANAGEMENT NOTIFICATIONS ====================

        const createdNotifications = await Notification.countDocuments({

            companyId: COMPANY_ID,

            alertId: alert._id,

            type: "route_deviation"

        })

        assert.equal(

            createdNotifications,

            expectedRecipients

        )

        console.log(

            "[PASS] Management notifications generated"

        )


        // ==================== TEST 3: EVENT IDEMPOTENCY ====================

        const repeated = await processRouteEventService(

            deviation._id

        )

        assert.equal(

            repeated.alreadyProcessed,

            true

        )

        const duplicateCount = await Alert.countDocuments({

            companyId: COMPANY_ID,

            deduplicationKey,

            status: {

                $in: ["open", "acknowledged"]

            }

        })

        assert.equal(

            duplicateCount,

            1

        )

        const unchangedNotifications = await Notification.countDocuments({

            companyId: COMPANY_ID,

            alertId: alert._id,

            type: "route_deviation"

        })

        assert.equal(

            unchangedNotifications,

            expectedRecipients

        )

        const unchangedAlert = await Alert.findById(

            alert._id

        ).lean()

        assert.equal(

            unchangedAlert.triggerCount,

            alert.triggerCount

        )

        console.log(

            "[PASS] Duplicate event processing prevented"

        )


        // ==================== TEST 4: AUTOMATIC RECOVERY ====================

        console.log("\nTriggering route recovery...")

        const recoveryGPS = await sendGroup(

            token,

            10.1076,

            76.3516

        )

        const recovery = await waitForEvent(

            recoveryGPS,

            "route_recovered",

            "alert_resolved"

        )

        assert.equal(

            String(recovery.operationalAlertId),

            String(alert._id)

        )

        const resolvedAlert = await Alert.findById(

            alert._id

        ).lean()

        assert.equal(

            resolvedAlert.status,

            "resolved"

        )

        assert.ok(resolvedAlert.resolvedAt)

        assert.equal(

            resolvedAlert.resolvedBy,

            null

        )

        const recoveryNotifications = await Notification.countDocuments({

            companyId: COMPANY_ID,

            alertId: alert._id,

            type: "route_recovered"

        })

        assert.equal(

            recoveryNotifications,

            expectedRecipients

        )

        console.log(

            "[PASS] Alert automatically resolved"

        )

        console.log(

            "[PASS] Recovery notifications generated"

        )

        console.log("\n====================================")

        console.log("ALL PHASE 12.6 TESTS PASSED")

        console.log("====================================")

    } finally {

        await mongoose.disconnect()

        rl.close()

    }
}

main().catch(error => {

    console.error(

        "[FAIL]",

        error.message

    )

    process.exitCode = 1

})
