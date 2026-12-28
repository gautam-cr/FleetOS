require("dotenv").config()

const mongoose = require("mongoose")
const assert = require("node:assert/strict")

const connect = require("../config/db")

const User = require("../models/userModel")
const Company = require("../models/companyModel")
const Trip = require("../models/tripModel")
const TripRoute = require("../models/tripRouteModel")

const {
    generateAccessToken
} = require("../utils/generateToken")

const {

    selectTripBaseline,

    getTripMeasurements,

    summarizePlanning

} = require("../services/routeAnalyticsServices")


const COMPANY_A = "6b104797ecddcf8752e36ca4"

const BASE_URL =

    `http://localhost:${process.env.PORT || 5000}/api/analytics/routes`


// ==================== HELPERS ====================

const round = value =>

    Math.round(value * 100) / 100


const isDate = value =>

    value instanceof Date &&

    Number.isFinite(value.getTime())


const isNonNegative = value =>

    Number.isFinite(value) && value >= 0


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


// ==================== SYNTHETIC ROUTE TEST ====================

const testBaselineUtilities = () => {

    const trip = {

        _id: new mongoose.Types.ObjectId(),

        companyId: new mongoose.Types.ObjectId(),

        driverId: new mongoose.Types.ObjectId(),

        vehicleId: new mongoose.Types.ObjectId(),

        startedAt:

            new Date("2026-12-20T08:00:00Z"),

        completedAt:

            new Date("2026-12-20T10:00:00Z"),

        startOdometerKm: 1000,

        endOdometerKm: 1025
    }

    const baseline = {

        companyId: trip.companyId,

        tripId: trip._id,

        driverId: trip.driverId,

        vehicleId: trip.vehicleId,

        version: 2,

        isCurrent: false,

        calculatedAt:

            new Date("2026-12-20T07:00:00Z"),

        createdAt:

            new Date("2026-12-20T07:01:00Z"),

        distanceMeters: 20000,

        durationSeconds: 3600,

        waypoints: [

            {
                estimatedServiceSeconds: 0
            },

            {
                estimatedServiceSeconds: 1800
            }
        ],

        optimization: {

            isOptimized: true,

            originalDistanceMeters: 25000,

            originalDurationSeconds: 4500
        }
    }

    const routes = [

        {

            ...baseline,

            version: 1
        },

        baseline,

        {

            ...baseline,

            version: 3,

            isCurrent: true,

            calculatedAt:

                new Date("2026-12-20T08:30:00Z"),

            createdAt:

                new Date("2026-12-20T08:31:00Z")
        },

        {

            ...baseline,

            version: 4,

            createdAt:

                new Date("2026-12-20T09:00:00Z")
        },

        {

            ...baseline,

            version: 5,

            companyId: new mongoose.Types.ObjectId()
        }
    ]

    const selected = selectTripBaseline(

        trip,

        routes
    )

    assert.equal(selected.version, 2)

    const metrics = getTripMeasurements(

        trip,

        selected
    )

    assert.equal(metrics.actualDistanceKm, 25)

    assert.equal(metrics.plannedDistanceKm, 20)

    assert.equal(metrics.actualElapsedSeconds, 7200)

    assert.equal(metrics.plannedElapsedSeconds, 5400)

    const planning = summarizePlanning([baseline])

    assert.equal(

        planning.optimizationDistance.estimatedReductionKm,

        5
    )

    assert.equal(

        planning.optimizationDistance.reductionPercent,

        20
    )

    assert.equal(

        planning.optimizationDrivingTime.estimatedReductionMinutes,

        15
    )

    const noBaseline = getTripMeasurements(

        trip,

        null
    )

    assert.equal(noBaseline.actualDistanceKm, 25)

    assert.equal(noBaseline.plannedDistanceKm, null)
}


// ==================== VERIFY ACTUAL REPORT ====================

const verifyReport = async (

    report,

    companyId
) => {

    assert.equal(

        report.companyId,

        companyId.toString()
    )

    const startAt = new Date(report.period.startAt)

    const endAt = new Date(report.period.endExclusiveAt)

    const asOf = new Date(report.generatedAt)

    const dateRange = {

        $gte: startAt,

        $lt: endAt,

        $lte: asOf
    }

    const baseFilter = {

        companyId
    }

    if (report.filters.driverId) {

        baseFilter.driverId = report.filters.driverId
    }

    if (report.filters.vehicleId) {

        baseFilter.vehicleId = report.filters.vehicleId
    }

    const completedFilter = {

        ...baseFilter,

        status: "completed",

        completedAt: dateRange
    }

    if (report.filters.tripId) {

        completedFilter._id = report.filters.tripId
    }

    const completedTrips = await Trip.find(

        completedFilter

    ).lean()

    const stats = report.completedTripPerformance

    assert.equal(

        stats.completedTrips,

        completedTrips.length
    )

    let actualDistanceSamples = 0

    let actualDistance = 0

    let baselineCount = 0

    let comparableTrips = 0

    let pairedActualDistance = 0

    let pairedPlannedDistance = 0

    let durationSamples = 0

    let pairedActualSeconds = 0

    let pairedPlannedSeconds = 0

    for (const trip of completedTrips) {

        const validDistance =

            isNonNegative(trip.startOdometerKm) &&

            isNonNegative(trip.endOdometerKm) &&

            trip.endOdometerKm >= trip.startOdometerKm

        const distance = validDistance

            ? trip.endOdometerKm - trip.startOdometerKm

            : null

        if (validDistance) {

            actualDistanceSamples++

            actualDistance += distance
        }

        if (!isDate(trip.startedAt)) {

            continue
        }

        const baseline = await TripRoute.findOne({

            companyId,

            tripId: trip._id,

            driverId: trip.driverId,

            vehicleId: trip.vehicleId,

            calculatedAt: {

                $lte: trip.startedAt
            },

            createdAt: {

                $lte: trip.startedAt
            }

        })

            .sort({

                version: -1
            })

            .lean()

        if (!baseline) {

            continue
        }

        baselineCount++

        if (

            validDistance &&

            isNonNegative(baseline.distanceMeters) &&

            baseline.distanceMeters > 0

        ) {

            comparableTrips++

            pairedActualDistance += distance

            pairedPlannedDistance +=

                baseline.distanceMeters / 1000
        }

        const validServiceTime =

            Array.isArray(baseline.waypoints) &&

            baseline.waypoints.length >= 2 &&

            baseline.waypoints.every(

                waypoint => isNonNegative(

                    waypoint.estimatedServiceSeconds
                )
            )

        if (

            validServiceTime &&

            isNonNegative(baseline.durationSeconds) &&

            isDate(trip.completedAt) &&

            trip.completedAt >= trip.startedAt

        ) {

            const estimatedSeconds =

                baseline.durationSeconds +

                baseline.waypoints.reduce(

                    (sum, waypoint) =>

                        sum + waypoint.estimatedServiceSeconds,

                    0
                )

            if (estimatedSeconds > 0) {

                durationSamples++

                pairedPlannedSeconds += estimatedSeconds

                pairedActualSeconds +=

                    (

                        trip.completedAt -

                        trip.startedAt

                    ) / 1000
            }
        }

        const comparison = report.tripComparisons.find(

            item =>

                item.tripId === trip._id.toString()
        )

        if (comparison) {

            assert.equal(

                comparison.baseline.version,

                baseline.version
            )
        }
    }

    assert.equal(

        stats.baselineCoverage.withPreDepartureRoute,

        baselineCount
    )

    assert.equal(

        stats.actualDistance.measuredTrips,

        actualDistanceSamples
    )

    assert.equal(

        stats.actualDistance.totalKm,

        actualDistanceSamples

            ? round(actualDistance)

            : null
    )

    assert.equal(

        stats.distanceComparison.comparableTrips,

        comparableTrips
    )

    assert.equal(

        stats.distanceComparison.variancePercent,

        comparableTrips

            ? round(

                (

                    pairedActualDistance -

                    pairedPlannedDistance

                ) / pairedPlannedDistance * 100
            )

            : null
    )

    assert.equal(

        stats.durationComparison.comparableTrips,

        durationSamples
    )

    assert.equal(

        stats.durationComparison.varianceMinutes,

        durationSamples

            ? round(

                (

                    pairedActualSeconds -

                    pairedPlannedSeconds

                ) / 60
            )

            : null
    )


// ==================== VERIFY PLANNED OPTIMIZATION ====================

    const planFilter = {

        ...baseFilter,

        createdAt: dateRange
    }

    if (report.filters.tripId) {

        planFilter.tripId = report.filters.tripId
    }

    const plans = await TripRoute.find(

        planFilter

    )

        .sort({

            version: -1
        })

        .lean()

    const latest = new Map()

    for (const plan of plans) {

        const key = plan.tripId.toString()

        if (!latest.has(key)) {

            latest.set(key, plan)
        }
    }

    const optimized = [

        ...latest.values()

    ].filter(

        plan =>

            plan.optimization?.isOptimized === true
    )

    assert.equal(

        report.planning.routeVersionsSaved,

        plans.length
    )

    assert.equal(

        report.planning.tripsWithSavedPlans,

        latest.size
    )

    assert.equal(

        report.planning.optimizedLatestPlans,

        optimized.length
    )

    const distancePlans = optimized.filter(

        plan =>

            isNonNegative(

                plan.optimization.originalDistanceMeters

            ) &&

            plan.optimization.originalDistanceMeters > 0 &&

            isNonNegative(plan.distanceMeters)
    )

    const originalDistance = distancePlans.reduce(

        (total, plan) =>

            total + plan.optimization.originalDistanceMeters,

        0
    )

    const optimizedDistance = distancePlans.reduce(

        (total, plan) =>

            total + plan.distanceMeters,

        0
    )

    assert.equal(

        report.planning.optimizationDistance.measuredPlans,

        distancePlans.length
    )

    assert.equal(

        report.planning.optimizationDistance.estimatedReductionKm,

        distancePlans.length

            ? round(

                (

                    originalDistance -

                    optimizedDistance

                ) / 1000
            )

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


// ==================== TEST 1: ROUTE BASELINE ====================

        testBaselineUtilities()

        console.log(

            "[PASS] Pre-departure baseline, route version protection and efficiency calculations"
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

        const route = await TripRoute.findOne({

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

        assert.ok(driver, "Driver account not found")

        assert.ok(route, "Company A route not found")

        const tokenA = generateAccessToken(adminA)

        const tokenB = generateAccessToken(adminB)


// ==================== TEST 2: ACTUAL ANALYTICS ====================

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

            "[PASS] Actual distance, duration and planned optimization analytics"
        )


// ==================== TEST 3: FILTERING ====================

        const filtered = await request(

            tokenA,

            200,

            `?tripId=${route.tripId}&page=1&limit=1`
        )

        assert.equal(

            filtered.report.filters.tripId,

            route.tripId.toString()
        )

        await verifyReport(

            filtered.report,

            COMPANY_A
        )

        await request(

            tokenA,

            400,

            "?tripId=invalid"
        )

        await request(

            tokenA,

            404,

            `?tripId=${new mongoose.Types.ObjectId()}`
        )

        console.log(

            "[PASS] Trip filters, pagination and invalid resource rejection"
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

            tokenB,

            404,

            `?tripId=${route.tripId}`
        )

        await request(

            tokenA,

            400,

            `?companyId=${adminB.companyId}`
        )

        console.log(

            "[PASS] Authentication, RBAC and tenant isolation"
        )

        console.log("\nCompany A route efficiency:")

        console.log(

            JSON.stringify(responseA.report, null, 2)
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