require("dotenv").config()

const mongoose = require("mongoose")

const assert = require("node:assert/strict")

const connect = require("../config/db")

const User = require("../models/userModel")

const Company = require("../models/companyModel")

const Driver = require("../models/driverModel")

const Vehicle = require("../models/vehicleModel")

const Trip = require("../models/tripModel")

const {

    generateAccessToken

} = require("../utils/generateToken")


const COMPANY_A = "6b104797ecddcf8752e36ca4"

const BASE_URL =

    `http://localhost:${process.env.PORT || 5000}/api/analytics/trips`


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


// ==================== CALCULATION HELPERS ====================

const isDate = value =>

    value instanceof Date &&

    Number.isFinite(value.getTime())


const round = value =>

    Math.round(value * 100) / 100


const percentage = (count, total) =>

    total ? round(count / total * 100) : null


const averageMinutes = values =>

    values.length

        ? round(

            values.reduce(

                (sum, value) => sum + value,

                0

            ) / values.length / 60000
        )

        : null


// ==================== VERIFY REPORT ====================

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

    const endAt = new Date(

        report.period.endExclusiveAt
    )

    const inPeriod = value =>

        isDate(value) &&

        value >= startAt &&

        value < endAt &&

        value <= asOf

    const filter = {

        companyId
    }

    if (report.filters.driverId) {

        filter.driverId = report.filters.driverId
    }

    if (report.filters.vehicleId) {

        filter.vehicleId = report.filters.vehicleId
    }

    const trips = await Trip.find(filter)

        .select(

            "status isActive createdAt scheduledStartAt expectedEndAt startedAt completedAt failedAt cancelledAt startOdometerKm endOdometerKm"
        )

        .lean()


// ==================== COHORT VERIFICATION ====================

    const cohort = trips.filter(

        trip => inPeriod(trip.createdAt)
    )

    const active = cohort.filter(

        trip =>

            trip.isActive === true &&

            ["assigned", "in_progress"].includes(trip.status)
    )

    const overdue = active.filter(

        trip =>

            isDate(trip.expectedEndAt) &&

            trip.expectedEndAt <= asOf
    )

    const overdueDepartures = active.filter(

        trip =>

            trip.status === "assigned" &&

            isDate(trip.scheduledStartAt) &&

            trip.scheduledStartAt <= asOf
    )

    assert.equal(

        report.cohort.totalCreated,

        cohort.length
    )

    assert.equal(

        report.cohort.activeReservations,

        active.length
    )

    assert.equal(

        report.cohort.overdueNow,

        overdue.length
    )

    assert.equal(

        report.cohort.overdueDeparturesNow,

        overdueDepartures.length
    )

    assert.equal(

        Object.values(

            report.cohort.byCurrentStatus

        ).reduce((sum, value) => sum + value, 0),

        cohort.length
    )


// ==================== DEPARTURE VERIFICATION ====================

    const started = trips.filter(

        trip => inPeriod(trip.startedAt)
    )

    const onTimeDepartures = started.filter(

        trip =>

            isDate(trip.scheduledStartAt) &&

            trip.startedAt <= trip.scheduledStartAt
    )

    const lateDepartures = started.filter(

        trip =>

            isDate(trip.scheduledStartAt) &&

            trip.startedAt > trip.scheduledStartAt
    )

    assert.equal(

        report.departures.started,

        started.length
    )

    assert.equal(

        report.departures.startedBySchedule,

        onTimeDepartures.length
    )

    assert.equal(

        report.departures.startedLate,

        lateDepartures.length
    )

    assert.equal(

        report.departures.punctualityRatePercent,

        percentage(

            onTimeDepartures.length,

            onTimeDepartures.length + lateDepartures.length
        )
    )

    assert.equal(

        report.departures.averageLateDepartureMinutes,

        averageMinutes(

            lateDepartures.map(

                trip =>

                    trip.startedAt -

                    trip.scheduledStartAt
            )
        )
    )


// ==================== TERMINAL OUTCOMES ====================

    const completed = trips.filter(

        trip =>

            trip.status === "completed" &&

            inPeriod(trip.completedAt)
    )

    const failed = trips.filter(

        trip =>

            trip.status === "failed" &&

            inPeriod(trip.failedAt)
    )

    const cancelled = trips.filter(

        trip =>

            trip.status === "cancelled" &&

            inPeriod(trip.cancelledAt)
    )

    assert.equal(

        report.activity.completed,

        completed.length
    )

    assert.equal(

        report.activity.failed,

        failed.length
    )

    assert.equal(

        report.activity.cancelled,

        cancelled.length
    )

    assert.equal(

        report.activity.successRatePercent,

        percentage(

            completed.length,

            completed.length + failed.length
        )
    )


// ==================== COMPLETION PUNCTUALITY ====================

    const onTime = completed.filter(

        trip =>

            isDate(trip.expectedEndAt) &&

            trip.completedAt <= trip.expectedEndAt
    )

    const late = completed.filter(

        trip =>

            isDate(trip.expectedEndAt) &&

            trip.completedAt > trip.expectedEndAt
    )

    assert.equal(

        report.performance.completionPunctuality.onTime,

        onTime.length
    )

    assert.equal(

        report.performance.completionPunctuality.late,

        late.length
    )

    assert.equal(

        report.performance.completionPunctuality.ratePercent,

        percentage(

            onTime.length,

            onTime.length + late.length
        )
    )


// ==================== DURATION VERIFICATION ====================

    const durations = completed

        .filter(

            trip =>

                isDate(trip.startedAt) &&

                trip.completedAt >= trip.startedAt
        )

        .map(

            trip =>

                trip.completedAt - trip.startedAt
        )

    assert.equal(

        report.performance.duration.durationSamples,

        durations.length
    )

    assert.equal(

        report.performance.duration.averageTripDurationMinutes,

        averageMinutes(durations)
    )

    assert.equal(

        report.performance.duration.averageLateCompletionMinutes,

        averageMinutes(

            late.map(

                trip =>

                    trip.completedAt - trip.expectedEndAt
            )
        )
    )


// ==================== DISTANCE VERIFICATION ====================

    const distances = completed

        .filter(

            trip =>

                Number.isFinite(trip.startOdometerKm) &&

                Number.isFinite(trip.endOdometerKm) &&

                trip.startOdometerKm >= 0 &&

                trip.endOdometerKm >= trip.startOdometerKm
        )

        .map(

            trip =>

                trip.endOdometerKm - trip.startOdometerKm
        )

    const totalDistance = distances.reduce(

        (sum, value) => sum + value,

        0
    )

    assert.equal(

        report.performance.distance.measuredCompletedTrips,

        distances.length
    )

    assert.equal(

        report.performance.distance.totalDistanceKm,

        distances.length

            ? round(totalDistance)

            : null
    )

    assert.equal(

        report.performance.distance.averageDistanceKm,

        distances.length

            ? round(totalDistance / distances.length)

            : null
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

        const driverUser = await User.findOne({

            companyId: COMPANY_A,

            role: "driver",

            isActive: true
        })

        const driver = await Driver.findOne({

            companyId: COMPANY_A
        })

        const vehicle = await Vehicle.findOne({

            companyId: COMPANY_A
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

        assert.ok(driverUser, "Driver account not found")

        assert.ok(driver, "Driver profile not found")

        assert.ok(vehicle, "Vehicle not found")

        const tokenA = generateAccessToken(adminA)

        const tokenB = generateAccessToken(adminB)


// ==================== TEST 1: PERFORMANCE ACCURACY ====================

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

            "[PASS] Trip outcomes, punctuality, duration and distance calculations"
        )


// ==================== TEST 2: RESOURCE AND DATE FILTERS ====================

        const period = responseA.report.period

        const filtered = await request(

            tokenA,

            200,

            `?from=${period.from}&to=${period.to}&driverId=${driver._id}&vehicleId=${vehicle._id}`
        )

        assert.equal(

            filtered.report.filters.driverId,

            driver._id.toString()
        )

        assert.equal(

            filtered.report.filters.vehicleId,

            vehicle._id.toString()
        )

        await verifyReport(

            filtered.report,

            COMPANY_A
        )

        console.log(

            "[PASS] Date range, driver and vehicle filtering"
        )


// ==================== TEST 3: INVALID FILTERS ====================

        await request(

            tokenA,

            400,

            "?driverId=invalid"
        )

        await request(

            tokenA,

            400,

            "?from=2026-02-30&to=2026-03-01"
        )

        await request(

            tokenA,

            404,

            `?vehicleId=${new mongoose.Types.ObjectId()}`
        )

        console.log(

            "[PASS] Invalid dates, IDs and missing resource rejection"
        )


// ==================== TEST 4: SECURITY ====================

        await request(null, 401)

        await request(

            generateAccessToken(driverUser),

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

            tokenB,

            404,

            `?driverId=${driver._id}`
        )

        await request(

            tokenB,

            404,

            `?vehicleId=${vehicle._id}`
        )

        await request(

            tokenA,

            400,

            `?companyId=${adminB.companyId}`
        )

        console.log(

            "[PASS] Authentication, RBAC and cross-company resource isolation"
        )

        console.log("\nCompany A trip analytics:")

        console.log(

            JSON.stringify(responseA.report, null, 2)
        )

        console.log("\nAll 4 essential tests passed.")

    } catch (error) {

        console.error("\n[FAIL]", error.message)

        process.exitCode = 1

    } finally {

        await mongoose.disconnect()
    }
}

runTests()