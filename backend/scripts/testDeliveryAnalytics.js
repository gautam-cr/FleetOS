require("dotenv").config()

const mongoose = require("mongoose")

const assert = require("node:assert/strict")

const connect = require("../config/db")

const User = require("../models/userModel")

const Company = require("../models/companyModel")

const Delivery = require("../models/deliveryModel")

const {

    generateAccessToken

} = require("../utils/generateToken")


const COMPANY_A = "6b104797ecddcf8752e36ca4"

const BASE_URL =

    `http://localhost:${process.env.PORT || 5000}/api/analytics/deliveries`

const PENDING_STATUSES = [

    "created",

    "assigned",

    "in_transit",

    "arrived"
]


// ==================== HTTP HELPER ====================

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


// ==================== CALCULATION HELPERS ====================

const isDate = value =>

    value instanceof Date &&

    Number.isFinite(value.getTime())


const round = value =>

    Math.round(value * 100) / 100


const percentage = (count, total) =>

    total ? round(count / total * 100) : null


const averageMinutes = values => {

    if (!values.length) return null

    return round(

        values.reduce(

            (sum, value) => sum + value,

            0

        ) / values.length / 60000
    )
}


// ==================== INDEPENDENT REPORT VERIFICATION ====================

const verifyReport = async (

    report,

    companyId
) => {

    assert.equal(

        report.companyId,

        companyId.toString()
    )

    const asOf = new Date(report.generatedAt)

    const startAt = new Date(report.period.startAt)

    const endAt = new Date(report.period.endExclusiveAt)

    const inPeriod = value =>

        isDate(value) &&

        value >= startAt &&

        value < endAt &&

        value <= asOf

    const filter = {

        companyId
    }

    if (report.filters.priority) {

        filter.priority = report.filters.priority
    }

    const deliveries = await Delivery.find(filter)

        .select(

            "status priority createdAt expectedDeliveryAt pickedUpAt deliveredAt failedAt cancelledAt"
        )

        .lean()

    const cohort = deliveries.filter(

        delivery => inPeriod(delivery.createdAt)
    )

    const pending = cohort.filter(

        delivery => PENDING_STATUSES.includes(

            delivery.status
        )
    )

    const overdue = pending.filter(

        delivery =>

            isDate(delivery.expectedDeliveryAt) &&

            delivery.expectedDeliveryAt <= asOf
    )

    assert.equal(

        report.cohort.totalCreated,

        cohort.length
    )

    assert.equal(

        report.cohort.pendingNow,

        pending.length
    )

    assert.equal(

        report.cohort.overdueNow,

        overdue.length
    )

    assert.equal(

        Object.values(

            report.cohort.byCurrentStatus

        ).reduce((sum, value) => sum + value, 0),

        cohort.length
    )

    assert.equal(

        Object.values(

            report.cohort.byPriority

        ).reduce((sum, value) => sum + value, 0),

        cohort.length
    )

    const delivered = deliveries.filter(

        delivery =>

            delivery.status === "delivered" &&

            inPeriod(delivery.deliveredAt)
    )

    const failed = deliveries.filter(

        delivery =>

            delivery.status === "failed" &&

            inPeriod(delivery.failedAt)
    )

    const cancelled = deliveries.filter(

        delivery =>

            delivery.status === "cancelled" &&

            inPeriod(delivery.cancelledAt)
    )

    assert.equal(

        report.activity.delivered,

        delivered.length
    )

    assert.equal(

        report.activity.failed,

        failed.length
    )

    assert.equal(

        report.activity.cancelled,

        cancelled.length
    )

    const measured =

        delivered.length + failed.length

    assert.equal(

        report.activity.successRatePercent,

        percentage(delivered.length, measured)
    )

    const onTime = delivered.filter(

        delivery =>

            isDate(delivery.expectedDeliveryAt) &&

            delivery.deliveredAt <=

                delivery.expectedDeliveryAt
    )

    const late = delivered.filter(

        delivery =>

            isDate(delivery.expectedDeliveryAt) &&

            delivery.deliveredAt >

                delivery.expectedDeliveryAt
    )

    assert.equal(

        report.performance.onTimeDelivery.onTime,

        onTime.length
    )

    assert.equal(

        report.performance.onTimeDelivery.late,

        late.length
    )

    assert.equal(

        report.performance.onTimeDelivery.unclassified,

        delivered.length - onTime.length - late.length
    )

    assert.equal(

        report.performance.onTimeDelivery.ratePercent,

        percentage(

            onTime.length,

            onTime.length + late.length
        )
    )

    const transitDurations = delivered

        .filter(

            delivery =>

                isDate(delivery.pickedUpAt) &&

                delivery.deliveredAt >=

                    delivery.pickedUpAt
        )

        .map(

            delivery =>

                delivery.deliveredAt -

                delivery.pickedUpAt
        )

    const turnaroundDurations = delivered

        .filter(

            delivery =>

                isDate(delivery.createdAt) &&

                delivery.deliveredAt >=

                    delivery.createdAt
        )

        .map(

            delivery =>

                delivery.deliveredAt -

                delivery.createdAt
        )

    const lateDurations = late.map(

        delivery =>

            delivery.deliveredAt -

            delivery.expectedDeliveryAt
    )

    assert.equal(

        report.performance.duration.transitSamples,

        transitDurations.length
    )

    assert.equal(

        report.performance.duration.averageTransitMinutes,

        averageMinutes(transitDurations)
    )

    assert.equal(

        report.performance.duration.averageTurnaroundMinutes,

        averageMinutes(turnaroundDurations)
    )

    assert.equal(

        report.performance.duration.averageLateMinutes,

        averageMinutes(lateDurations)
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

        assert.ok(driver, "Driver not found")

        const tokenA = generateAccessToken(adminA)

        const tokenB = generateAccessToken(adminB)


// ==================== TEST 1: DELIVERY DATA ACCURACY ====================

        const responseA = await request(

            tokenA,

            200
        )

        assert.equal(responseA.success, true)

        assert.equal(

            responseA.report.period.days,

            30
        )

        await verifyReport(

            responseA.report,

            COMPANY_A
        )

        console.log(

            "[PASS] Delivery totals, success rates, SLA and duration calculations"
        )


// ==================== TEST 2: DATE AND PRIORITY FILTERS ====================

        const today = responseA.report.period.to

        const filtered = await request(

            tokenA,

            200,

            `?from=${today}&to=${today}&priority=high`
        )

        assert.equal(

            filtered.report.period.days,

            1
        )

        assert.equal(

            filtered.report.filters.priority,

            "high"
        )

        const localStart = new Date(

            new Date(filtered.report.period.startAt).getTime()

            + 330 * 60 * 1000
        )

        assert.equal(

            localStart.toISOString(),

            `${today}T00:00:00.000Z`
        )

        await verifyReport(

            filtered.report,

            COMPANY_A
        )

        console.log(

            "[PASS] Date range, IST boundaries and priority filtering"
        )


// ==================== TEST 3: VALIDATION ====================

        await request(

            tokenA,

            400,

            "?priority=invalid"
        )

        await request(

            tokenA,

            400,

            "?from=2026-02-30&to=2026-03-01"
        )

        await request(

            tokenA,

            400,

            `?from=${today}`
        )

        console.log(

            "[PASS] Invalid query and date rejection"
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

        console.log(

            "\nCompany A delivery analytics:"
        )

        console.log(

            JSON.stringify(responseA.report, null, 2)
        )

        console.log(

            "\nAll 4 essential tests passed."
        )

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