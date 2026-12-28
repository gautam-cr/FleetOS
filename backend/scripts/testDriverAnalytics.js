require("dotenv").config()

const mongoose = require("mongoose")
const assert = require("node:assert/strict")

const connect = require("../config/db")

const User = require("../models/userModel")
const Company = require("../models/companyModel")
const Driver = require("../models/driverModel")
const Trip = require("../models/tripModel")
const Delivery = require("../models/deliveryModel")

const {
    generateAccessToken
} = require("../utils/generateToken")


const COMPANY_A = "6b104797ecddcf8752e36ca4"

const BASE_URL =

    `http://localhost:${process.env.PORT || 5000}/api/analytics/drivers`


// ==================== HELPERS ====================

const isDate = value =>

    value instanceof Date &&

    Number.isFinite(value.getTime())

const round = value =>

    Math.round(value * 100) / 100

const percentage = (value, total) =>

    total ? round(value / total * 100) : null

const averageMinutes = values =>

    values.length

        ? round(

            values.reduce(

                (sum, value) => sum + value,

                0

            ) / values.length / 60000
        )

        : null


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


// ==================== VERIFY PERFORMANCE CALCULATIONS ====================

const verifyMetrics = (
    actualTrips,
    actualDeliveries,
    trips,
    deliveries,
    inPeriod
) => {

    const started = trips.filter(

        trip => inPeriod(trip.startedAt)
    )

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

    assert.equal(actualTrips.started, started.length)

    assert.equal(actualTrips.completed, completed.length)

    assert.equal(actualTrips.failed, failed.length)

    assert.equal(actualTrips.cancelled, cancelled.length)

    assert.equal(

        actualTrips.successRatePercent,

        percentage(

            completed.length,

            completed.length + failed.length
        )
    )

    const onTimeStarts = started.filter(

        trip =>

            isDate(trip.scheduledStartAt) &&

            trip.startedAt <= trip.scheduledStartAt
    )

    const classifiedStarts = started.filter(

        trip => isDate(trip.scheduledStartAt)
    )

    assert.equal(

        actualTrips.departurePunctuality.ratePercent,

        percentage(

            onTimeStarts.length,

            classifiedStarts.length
        )
    )

    const onTimeCompletions = completed.filter(

        trip =>

            isDate(trip.expectedEndAt) &&

            trip.completedAt <= trip.expectedEndAt
    )

    const classifiedCompletions = completed.filter(

        trip => isDate(trip.expectedEndAt)
    )

    assert.equal(

        actualTrips.completionPunctuality.ratePercent,

        percentage(

            onTimeCompletions.length,

            classifiedCompletions.length
        )
    )

    const durations = completed

        .filter(

            trip =>

                isDate(trip.startedAt) &&

                trip.completedAt >= trip.startedAt
        )

        .map(

            trip =>

                trip.completedAt -

                trip.startedAt
        )

    assert.equal(

        actualTrips.duration.averageMinutes,

        averageMinutes(durations)
    )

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

                trip.endOdometerKm -

                trip.startOdometerKm
        )

    assert.equal(

        actualTrips.distance.totalKm,

        distances.length

            ? round(

                distances.reduce(

                    (sum, value) => sum + value,

                    0
                )
            )

            : null
    )


// ==================== DELIVERY CALCULATIONS ====================

    const delivered = deliveries.filter(

        delivery =>

            delivery.status === "delivered" &&

            inPeriod(delivery.deliveredAt)
    )

    const failedDeliveries = deliveries.filter(

        delivery =>

            delivery.status === "failed" &&

            inPeriod(delivery.failedAt)
    )

    const onTimeDeliveries = delivered.filter(

        delivery =>

            isDate(delivery.expectedDeliveryAt) &&

            delivery.deliveredAt <= delivery.expectedDeliveryAt
    )

    const classifiedDeliveries = delivered.filter(

        delivery => isDate(delivery.expectedDeliveryAt)
    )

    assert.equal(

        actualDeliveries.delivered,

        delivered.length
    )

    assert.equal(

        actualDeliveries.failed,

        failedDeliveries.length
    )

    assert.equal(

        actualDeliveries.successRatePercent,

        percentage(

            delivered.length,

            delivered.length + failedDeliveries.length
        )
    )

    assert.equal(

        actualDeliveries.onTimeDelivery.ratePercent,

        percentage(

            onTimeDeliveries.length,

            classifiedDeliveries.length
        )
    )

    const transitDurations = delivered

        .filter(

            delivery =>

                isDate(delivery.pickedUpAt) &&

                delivery.deliveredAt >= delivery.pickedUpAt
        )

        .map(

            delivery =>

                delivery.deliveredAt -

                delivery.pickedUpAt
        )

    assert.equal(

        actualDeliveries.transit.averageMinutes,

        averageMinutes(transitDurations)
    )
}


// ==================== VERIFY COMPLETE REPORT ====================

const verifyReport = async (report, companyId) => {

    assert.equal(

        report.companyId,

        companyId.toString()
    )

    const startAt = new Date(report.period.startAt)

    const endAt = new Date(report.period.endExclusiveAt)

    const asOf = new Date(report.generatedAt)

    const inPeriod = value =>

        isDate(value) &&

        value >= startAt &&

        value < endAt &&

        value <= asOf

    const filter = {

        companyId
    }

    if (report.filters.driverId) {

        filter._id = report.filters.driverId
    }

    let profiles = await Driver.find(filter).lean()

    const users = await User.find({

        companyId,

        role: "driver",

        _id: {

            $in: profiles

                .map(profile => profile.userId)

                .filter(Boolean)
        }

    }).select("isActive").lean()

    const userMap = new Map(

        users.map(user => [

            user._id.toString(),

            user
        ])
    )

    profiles = profiles.map(profile => {

        const user = userMap.get(

            profile.userId?.toString()
        )

        return {

            ...profile,

            accountStatus: !user

                ? "unlinked"

                : user.isActive === true

                    ? "active"

                    : "inactive"
        }
    })

    if (report.filters.accountStatus) {

        profiles = profiles.filter(

            profile =>

                profile.accountStatus ===

                report.filters.accountStatus
        )
    }

    const ids = profiles.map(profile => profile._id)

    const trips = await Trip.find({

        companyId,

        driverId: {
            $in: ids
        }

    }).lean()

    const deliveries = await Delivery.find({

        companyId,

        assignedDriver: {
            $in: ids
        }

    }).lean()

    assert.equal(

        report.summary.drivers.totalProfiles,

        profiles.length
    )

    assert.equal(

        report.pagination.totalDrivers,

        profiles.length
    )

    for (const status of ["active", "inactive", "unlinked"]) {

        assert.equal(

            report.summary.drivers[status],

            profiles.filter(

                profile => profile.accountStatus === status

            ).length
        )
    }

    verifyMetrics(

        report.summary.trips,

        report.summary.deliveries,

        trips,

        deliveries,

        inPeriod
    )

    for (const driver of report.drivers) {

        const driverTrips = trips.filter(

            trip =>

                trip.driverId.toString() === driver.driverId
        )

        const driverDeliveries = deliveries.filter(

            delivery =>

                delivery.assignedDriver.toString() ===

                driver.driverId
        )

        const profile = profiles.find(

            profile =>

                profile._id.toString() === driver.driverId
        )

        assert.ok(profile)

        assert.equal(

            driver.accountStatus,

            profile.accountStatus
        )

        verifyMetrics(

            driver.trips,

            driver.deliveries,

            driverTrips,

            driverDeliveries,

            inPeriod
        )
    }
}


// ==================== MAIN TEST ====================

const runTests = async () => {

    try {

        if (process.env.NODE_ENV === "production") {

            throw new Error(

                "Do not run development tests in production"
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

            companyId: COMPANY_A,

            userId: driverUser?._id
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

        const tokenA = generateAccessToken(adminA)

        const tokenB = generateAccessToken(adminB)


// ==================== TEST 1: PERFORMANCE ACCURACY ====================

        const responseA = await request(

            tokenA,

            200
        )

        assert.equal(responseA.success, true)

        await verifyReport(

            responseA.report,

            COMPANY_A
        )

        console.log(

            "[PASS] Driver trip, delivery, punctuality and distance calculations"
        )


// ==================== TEST 2: FILTERING ====================

        const filtered = await request(

            tokenA,

            200,

            `?driverId=${driver._id}&accountStatus=active&page=1&limit=1`
        )

        assert.equal(

            filtered.report.drivers.length,

            1
        )

        assert.equal(

            filtered.report.drivers[0].driverId,

            driver._id.toString()
        )

        await verifyReport(

            filtered.report,

            COMPANY_A
        )

        const inactiveReport = await request(

            tokenA,

            200,

            "?accountStatus=inactive"
        )

        await verifyReport(

            inactiveReport.report,

            COMPANY_A
        )

        console.log(

            "[PASS] Driver selection, account status and pagination"
        )


// ==================== TEST 3: VALIDATION ====================

        await request(

            tokenA,

            400,

            "?driverId=invalid"
        )

        await request(

            tokenA,

            400,

            "?accountStatus=invalid"
        )

        await request(

            tokenA,

            404,

            `?driverId=${new mongoose.Types.ObjectId()}`
        )

        console.log(

            "[PASS] Invalid filters and missing driver rejection"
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

            tokenA,

            400,

            `?companyId=${adminB.companyId}`
        )

        console.log(

            "[PASS] Authentication, RBAC and cross-company driver isolation"
        )

        console.log("\nCompany A driver performance:")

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