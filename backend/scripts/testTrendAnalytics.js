require("dotenv").config()

const mongoose = require("mongoose")
const assert = require("node:assert/strict")

const connect = require("../config/db")

const User = require("../models/userModel")
const Company = require("../models/companyModel")
const Delivery = require("../models/deliveryModel")
const Trip = require("../models/tripModel")
const Alert = require("../models/alertModel")
const TripRoute = require("../models/tripRouteModel")

const {
    generateAccessToken
} = require("../utils/generateToken")

const {
    buildTrendSeries
} = require("../services/trendAnalyticsServices")


const COMPANY_A = "6b104797ecddcf8752e36ca4"

const BASE_URL =

    `http://localhost:${process.env.PORT || 5000}/api/analytics/trends`

const IST_OFFSET_MS = 330 * 60 * 1000

const DAY_MS = 86400000


// ==================== HELPERS ====================

const isDate = value =>

    value instanceof Date &&

    Number.isFinite(value.getTime())

const round = value =>

    Math.round(value * 100) / 100

const percentage = (value, total) =>

    total ? round(value / total * 100) : null


// ==================== HTTP REQUEST ====================

const request = async (

    token,

    expectedStatus,

    query = ""
) => {

    const headers = {}

    if (token) {

        headers.Authorization = `Bearer ${token}`
    }

    const response = await fetch(

        `${BASE_URL}${query}`,

        {

            headers,

            signal: AbortSignal.timeout(15000)
        }
    )

    const raw = await response.text()

    assert.equal(

        response.status,

        expectedStatus,

        raw
    )

    return JSON.parse(raw)
}


// ==================== SYNTHETIC BUCKET TEST ====================

const testCalendarBuckets = () => {

    const period = {

        from: "2026-12-27",

        to: "2026-12-29"
    }

    const daily = buildTrendSeries(

        period,

        "day"
    )

    assert.equal(daily.series.length, 3)

    assert.equal(

        daily.series[0].deliveries.created,

        0
    )

    assert.equal(

        daily.totals.deliveries.successRatePercent,

        null
    )

    const weekly = buildTrendSeries(

        period,

        "week"
    )

    assert.equal(weekly.series.length, 2)

    assert.equal(

        weekly.series[0].bucketStart,

        "2026-12-21"
    )

    assert.equal(

        weekly.series[0].days,

        1
    )

    assert.equal(

        weekly.series[1].bucketStart,

        "2026-12-28"
    )

    assert.equal(

        weekly.series[1].days,

        2
    )

    const monthly = buildTrendSeries(

        {

            from: "2026-12-31",

            to: "2027-01-02"
        },

        "month"
    )

    assert.equal(monthly.series.length, 2)

    assert.equal(

        monthly.series[1].bucketStart,

        "2027-01-01"
    )
}


// ==================== EXPECTED METRICS ====================

const createExpected = () => ({

    deliveryCreated: 0,

    deliveryDelivered: 0,

    deliveryFailed: 0,

    deliveryCancelled: 0,

    deliveryOnTime: 0,

    deliveryLate: 0,

    tripCreated: 0,

    tripStarted: 0,

    tripCompleted: 0,

    tripFailed: 0,

    tripCancelled: 0,

    tripOnTime: 0,

    tripLate: 0,

    tripDistanceSamples: 0,

    tripDistanceKm: 0,

    alertCreated: 0,

    alertAcknowledged: 0,

    alertResolved: 0,

    routeVersionsSaved: 0,

    optimizedRouteVersionsSaved: 0
})


// ==================== VERIFY INDIVIDUAL METRICS ====================

const verifyMetrics = (actual, expected) => {

    assert.equal(

        actual.deliveries.created,

        expected.deliveryCreated
    )

    assert.equal(

        actual.deliveries.delivered,

        expected.deliveryDelivered
    )

    assert.equal(

        actual.deliveries.failed,

        expected.deliveryFailed
    )

    assert.equal(

        actual.deliveries.cancelled,

        expected.deliveryCancelled
    )

    assert.equal(

        actual.deliveries.successRatePercent,

        percentage(

            expected.deliveryDelivered,

            expected.deliveryDelivered +

            expected.deliveryFailed
        )
    )

    assert.equal(

        actual.deliveries.onTimeRatePercent,

        percentage(

            expected.deliveryOnTime,

            expected.deliveryOnTime +

            expected.deliveryLate
        )
    )

    assert.equal(

        actual.trips.created,

        expected.tripCreated
    )

    assert.equal(

        actual.trips.started,

        expected.tripStarted
    )

    assert.equal(

        actual.trips.completed,

        expected.tripCompleted
    )

    assert.equal(

        actual.trips.failed,

        expected.tripFailed
    )

    assert.equal(

        actual.trips.cancelled,

        expected.tripCancelled
    )

    assert.equal(

        actual.trips.successRatePercent,

        percentage(

            expected.tripCompleted,

            expected.tripCompleted +

            expected.tripFailed
        )
    )

    assert.equal(

        actual.trips.onTimeRatePercent,

        percentage(

            expected.tripOnTime,

            expected.tripOnTime +

            expected.tripLate
        )
    )

    assert.equal(

        actual.trips.distance.measuredCompletedTrips,

        expected.tripDistanceSamples
    )

    assert.equal(

        actual.trips.distance.totalKm,

        expected.tripDistanceSamples

            ? round(expected.tripDistanceKm)

            : null
    )

    assert.equal(

        actual.alerts.created,

        expected.alertCreated
    )

    assert.equal(

        actual.alerts.acknowledged,

        expected.alertAcknowledged
    )

    assert.equal(

        actual.alerts.resolved,

        expected.alertResolved
    )

    assert.equal(

        actual.routes.versionsSaved,

        expected.routeVersionsSaved
    )

    assert.equal(

        actual.routes.optimizedVersionsSaved,

        expected.optimizedRouteVersionsSaved
    )
}


// ==================== INDEPENDENT REPORT VERIFICATION ====================

const verifyReport = async (report, companyId) => {

    assert.equal(

        report.companyId,

        companyId.toString()
    )

    const startAt = new Date(report.period.startAt)

    const endAt = new Date(report.period.endExclusiveAt)

    const asOf = new Date(report.generatedAt)

    assert.equal(

        report.bucketCount,

        report.series.length
    )

    assert.equal(

        report.series.reduce(

            (sum, bucket) => sum + bucket.days,

            0
        ),

        report.period.days
    )

    assert.equal(

        report.series[0].from,

        report.period.from
    )

    assert.equal(

        report.series.at(-1).to,

        report.period.to
    )

    let nextDay = report.period.from

    for (const bucket of report.series) {

        assert.equal(bucket.from, nextDay)

        const from = new Date(

            `${bucket.from}T00:00:00Z`
        )

        const to = new Date(

            `${bucket.to}T00:00:00Z`
        )

        assert.equal(

            bucket.days,

            (to - from) / DAY_MS + 1
        )

        nextDay = new Date(

            to.getTime() + DAY_MS

        ).toISOString().slice(0, 10)

        if (report.granularity === "week") {

            assert.equal(

                new Date(

                    `${bucket.bucketStart}T00:00:00Z`

                ).getUTCDay(),

                1
            )
        }

        if (report.granularity === "month") {

            assert.equal(

                bucket.bucketStart.slice(8),

                "01"
            )
        }
    }

    const expectedBuckets = report.series.map(

        () => createExpected()
    )

    const totals = createExpected()

    const record = (date, update) => {

        if (

            !isDate(date) ||

            date < startAt ||

            date >= endAt ||

            date > asOf

        ) {

            return
        }

        const localDay = new Date(

            date.getTime() + IST_OFFSET_MS

        ).toISOString().slice(0, 10)

        const index = report.series.findIndex(

            bucket =>

                localDay >= bucket.from &&

                localDay <= bucket.to
        )

        assert.ok(index >= 0)

        update(expectedBuckets[index])

        update(totals)
    }

    const filter = {

        companyId
    }

    const [

        deliveries,

        trips,

        alerts,

        routes

    ] = await Promise.all([

        Delivery.find(filter)

            .select(

                "status createdAt deliveredAt failedAt cancelledAt expectedDeliveryAt"
            )

            .lean(),

        Trip.find(filter)

            .select(

                "status createdAt startedAt completedAt failedAt cancelledAt expectedEndAt startOdometerKm endOdometerKm"
            )

            .lean(),

        Alert.find(filter)

            .select(

                "status createdAt acknowledgedAt resolvedAt"
            )

            .lean(),

        TripRoute.find(filter)

            .select(

                "createdAt optimization.isOptimized"
            )

            .lean()
    ])


// ==================== DELIVERY EVENTS ====================

    for (const delivery of deliveries) {

        record(delivery.createdAt, metrics => {

            metrics.deliveryCreated++
        })

        if (delivery.status === "delivered") {

            record(delivery.deliveredAt, metrics => {

                metrics.deliveryDelivered++

                if (isDate(delivery.expectedDeliveryAt)) {

                    if (

                        delivery.deliveredAt <=

                        delivery.expectedDeliveryAt

                    ) {

                        metrics.deliveryOnTime++

                    } else {

                        metrics.deliveryLate++
                    }
                }
            })
        }

        if (delivery.status === "failed") {

            record(delivery.failedAt, metrics => {

                metrics.deliveryFailed++
            })
        }

        if (delivery.status === "cancelled") {

            record(delivery.cancelledAt, metrics => {

                metrics.deliveryCancelled++
            })
        }
    }


// ==================== TRIP EVENTS ====================

    for (const trip of trips) {

        record(trip.createdAt, metrics => {

            metrics.tripCreated++
        })

        record(trip.startedAt, metrics => {

            metrics.tripStarted++
        })

        if (trip.status === "completed") {

            record(trip.completedAt, metrics => {

                metrics.tripCompleted++

                if (isDate(trip.expectedEndAt)) {

                    if (trip.completedAt <= trip.expectedEndAt) {

                        metrics.tripOnTime++

                    } else {

                        metrics.tripLate++
                    }
                }

                if (

                    Number.isFinite(trip.startOdometerKm) &&

                    Number.isFinite(trip.endOdometerKm) &&

                    trip.startOdometerKm >= 0 &&

                    trip.endOdometerKm >= trip.startOdometerKm

                ) {

                    metrics.tripDistanceSamples++

                    metrics.tripDistanceKm +=

                        trip.endOdometerKm -

                        trip.startOdometerKm
                }
            })
        }

        if (trip.status === "failed") {

            record(trip.failedAt, metrics => {

                metrics.tripFailed++
            })
        }

        if (trip.status === "cancelled") {

            record(trip.cancelledAt, metrics => {

                metrics.tripCancelled++
            })
        }
    }


// ==================== ALERT EVENTS ====================

    for (const alert of alerts) {

        record(alert.createdAt, metrics => {

            metrics.alertCreated++
        })

        record(alert.acknowledgedAt, metrics => {

            metrics.alertAcknowledged++
        })

        if (alert.status === "resolved") {

            record(alert.resolvedAt, metrics => {

                metrics.alertResolved++
            })
        }
    }


// ==================== ROUTE EVENTS ====================

    for (const route of routes) {

        record(route.createdAt, metrics => {

            metrics.routeVersionsSaved++

            if (route.optimization?.isOptimized === true) {

                metrics.optimizedRouteVersionsSaved++
            }
        })
    }


// ==================== VERIFY ALL BUCKETS ====================

    report.series.forEach((bucket, index) => {

        verifyMetrics(

            bucket,

            expectedBuckets[index]
        )
    })

    verifyMetrics(

        report.totals,

        totals
    )
}


// ==================== MAIN TEST ====================

const runTests = async () => {

    try {

        if (process.env.NODE_ENV === "production") {

            throw new Error(

                "Development test must not run in production"
            )
        }

        if (

            !/^mongodb:\/\/(?:localhost|127\.0\.0\.1)(?::\d+)?\//i.test(

                process.env.CONNECTION_STRING || ""
            )

        ) {

            throw new Error(

                "Local MongoDB connection required"
            )
        }


// ==================== TEST 1: CALENDAR BUCKETS ====================

        testCalendarBuckets()

        console.log(

            "[PASS] Daily, Monday weekly and monthly zero-filled calendar buckets"
        )

        await connect()

        assert.equal(

            mongoose.connection.name.toLowerCase(),

            "fleetos"
        )

        const adminA = await User.findOne({

            companyId: COMPANY_A,

            role: "company_admin",

            isActive: true
        })

        const driver = await User.findOne({

            companyId: COMPANY_A,

            role: "driver",

            isActive: true
        })

        const otherAdmins = await User.find({

            companyId: {

                $ne: COMPANY_A
            },

            role: "company_admin",

            isActive: true
        })

        let adminB = null

        for (const candidate of otherAdmins) {

            if (await Company.exists({

                _id: candidate.companyId,

                isActive: true

            })) {

                adminB = candidate

                break
            }
        }

        assert.ok(adminA, "Company Admin A not found")

        assert.ok(adminB, "Company Admin B not found")

        assert.ok(driver, "Driver account not found")

        const tokenA = generateAccessToken(adminA)

        const tokenB = generateAccessToken(adminB)


// ==================== TEST 2: DAILY ACCURACY ====================

        const daily = await request(

            tokenA,

            200
        )

        assert.equal(daily.success, true)

        assert.equal(

            daily.report.series.length,

            30
        )

        await verifyReport(

            daily.report,

            COMPANY_A
        )

        console.log(

            "[PASS] Daily delivery, trip, alert and route event accuracy"
        )


// ==================== TEST 3: WEEKLY AND MONTHLY ====================

        const period = daily.report.period

        for (const granularity of ["week", "month"]) {

            const result = await request(

                tokenA,

                200,

                `?from=${period.from}&to=${period.to}&granularity=${granularity}`
            )

            assert.equal(

                result.report.granularity,

                granularity
            )

            await verifyReport(

                result.report,

                COMPANY_A
            )
        }

        await request(

            tokenA,

            400,

            "?granularity=year"
        )

        await request(

            tokenA,

            400,

            "?from=2026-02-30&to=2026-03-01"
        )

        console.log(

            "[PASS] Weekly and monthly aggregation, date validation and granularity restrictions"
        )


// ==================== TEST 4: SECURITY ====================

        await request(null, 401)

        await request(

            generateAccessToken(driver),

            403
        )

        const responseB = await request(

            tokenB,

            200
        )

        await verifyReport(

            responseB.report,

            adminB.companyId
        )

        await request(

            tokenA,

            400,

            `?companyId=${adminB.companyId}`
        )

        console.log(

            "[PASS] Authentication, RBAC and tenant isolation"
        )

        console.log("\nCompany A historical trend totals:")

        console.log(

            JSON.stringify(daily.report.totals, null, 2)
        )

        console.log("\nAll 4 essential tests passed.")

    } catch (error) {

        console.error(

            "\n[FAIL]",

            error.message
        )

        process.exitCode = 1

    } finally {

        await mongoose.disconnect()
    }
}

runTests()