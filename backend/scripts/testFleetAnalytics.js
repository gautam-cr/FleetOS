require("dotenv").config()

const mongoose = require("mongoose")

const assert = require("node:assert/strict")

const connect = require("../config/db")

const User = require("../models/userModel")

const Company = require("../models/companyModel")

const Vehicle = require("../models/vehicleModel")

const Trip = require("../models/tripModel")

const {

    generateAccessToken

} = require("../utils/generateToken")

const {

    mergeIntervalDuration

} = require("../services/fleetAnalyticsServices")


const COMPANY_A = "6b104797ecddcf8752e36ca4"

const BASE_URL =

    `http://localhost:${process.env.PORT || 5000}/api/analytics/fleet`

const HOUR_MS = 3600000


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


// ==================== INDEPENDENT OCCUPANCY CALCULATION ====================

// Sweep-line calculation independently verifies interval merging.

const calculateUniqueTime = intervals => {

    const events = []

    for (const [start, end] of intervals) {

        events.push([start, 1])

        events.push([end, -1])
    }

    events.sort((a, b) => a[0] - b[0])

    let active = 0

    let total = 0

    let previous = events[0]?.[0] || 0

    for (const [time, difference] of events) {

        if (active > 0) {

            total += time - previous
        }

        active += difference

        previous = time
    }

    return total
}


// ==================== VERIFY REPORT ====================

const verifyReport = async (

    report,

    companyId
) => {

    assert.equal(

        report.companyId,

        companyId.toString()
    )

    const filter = {

        companyId
    }

    if (report.filters.vehicleId) {

        filter._id = report.filters.vehicleId
    }

    if (report.filters.vehicleType) {

        filter.vehicleType = report.filters.vehicleType
    }

    const vehicles = await Vehicle.find(filter).lean()

    const activeVehicles = vehicles.filter(

        vehicle => vehicle.isActive === true
    )

    const operating = activeVehicles.filter(

        vehicle => vehicle.availabilityStatus === "on_trip"
    )

    const reserved = activeVehicles.filter(

        vehicle =>

            ["assigned", "on_trip"].includes(

                vehicle.availabilityStatus
            )
    )

    assert.equal(

        report.currentFleet.totalVehicles,

        vehicles.length
    )

    assert.equal(

        report.currentFleet.activeVehicles,

        activeVehicles.length
    )

    assert.equal(

        report.currentFleet.operatingRatePercent,

        percentage(

            operating.length,

            activeVehicles.length
        )
    )

    assert.equal(

        report.currentFleet.reservationRatePercent,

        percentage(

            reserved.length,

            activeVehicles.length
        )
    )

    const asOf = new Date(report.generatedAt)

    const reportStart =

        new Date(report.period.startAt).getTime()

    const reportEnd =

        new Date(report.effectiveEndAt).getTime()

    let totalOccupied = 0

    let measuredOccupied = 0

    let totalExposure = 0

    let measuredVehicles = 0

    let departures = 0

    let measuredDepartures = 0

    let overlappingTrips = 0

    let totalLoad = 0

    let totalCapacity = 0

    for (const vehicle of vehicles) {

        const vehicleStart = isDate(vehicle.createdAt)

            ? Math.max(

                reportStart,

                vehicle.createdAt.getTime()
            )

            : reportStart

        const trips = await Trip.find({

            companyId,

            vehicleId: vehicle._id

        }).lean()

        const intervals = []

        for (const trip of trips) {

            if (!isDate(trip.startedAt)) {

                continue
            }

            if (

                ![

                    "in_progress",

                    "completed",

                    "failed",

                    "cancelled"

                ].includes(trip.status)

            ) {

                continue
            }

            if (

                trip.status === "in_progress" &&

                trip.isActive !== true

            ) {

                continue
            }

            const start = trip.startedAt.getTime()

            if (

                start >= vehicleStart &&

                start < reportEnd

            ) {

                departures++

                if (

                    Number.isFinite(trip.totalWeightKg) &&

                    Number.isFinite(trip.vehicleCapacityKg) &&

                    trip.totalWeightKg > 0 &&

                    trip.vehicleCapacityKg > 0 &&

                    trip.totalWeightKg <= trip.vehicleCapacityKg

                ) {

                    measuredDepartures++

                    totalLoad += trip.totalWeightKg

                    totalCapacity += trip.vehicleCapacityKg
                }
            }

            const ends = {

                in_progress: asOf,

                completed: trip.completedAt,

                failed: trip.failedAt,

                cancelled: trip.cancelledAt
            }

            const end = ends[trip.status]

            if (

                !isDate(end) ||

                end > asOf ||

                end.getTime() < start

            ) {

                continue
            }

            const clippedStart = Math.max(

                start,

                vehicleStart
            )

            const clippedEnd = Math.min(

                end.getTime(),

                reportEnd
            )

            if (clippedEnd > clippedStart) {

                overlappingTrips++

                intervals.push([

                    clippedStart,

                    clippedEnd
                ])
            }
        }

        const occupied = calculateUniqueTime(intervals)

        totalOccupied += occupied

        if (

            vehicle.isActive === true &&

            isDate(vehicle.createdAt)

        ) {

            const exposure = Math.max(

                0,

                reportEnd - vehicleStart
            )

            if (exposure > 0) {

                measuredVehicles++

                totalExposure += exposure

                measuredOccupied += occupied

                assert.ok(occupied <= exposure)
            }
        }
    }

    assert.equal(

        report.periodActivity.departures,

        departures
    )

    assert.equal(

        report.periodActivity.overlappingTrips,

        overlappingTrips
    )

    assert.equal(

        report.periodActivity.observedTripOccupancyHours,

        round(totalOccupied / HOUR_MS)
    )

    assert.equal(

        report.periodActivity.capacity.measuredDepartures,

        measuredDepartures
    )

    assert.equal(

        report.periodActivity.capacity.weightedLoadUtilizationPercent,

        percentage(totalLoad, totalCapacity)
    )

    assert.equal(

        report.calendarUtilization.vehiclesWithExposure,

        measuredVehicles
    )

    assert.equal(

        report.calendarUtilization.calendarExposureHours,

        round(totalExposure / HOUR_MS)
    )

    assert.equal(

        report.calendarUtilization.ratePercent,

        percentage(measuredOccupied, totalExposure)
    )

    assert.equal(

        report.pagination.totalVehicles,

        vehicles.length
    )

    for (const vehicle of report.vehicles) {

        if (vehicle.calendarOccupancyPercent !== null) {

            assert.ok(

                vehicle.calendarOccupancyPercent >= 0 &&

                vehicle.calendarOccupancyPercent <= 100
            )
        }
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

        const driver = await User.findOne({

            companyId: COMPANY_A,

            role: "driver",

            isActive: true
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

        assert.ok(driver, "Driver not found")

        assert.ok(vehicle, "Vehicle not found")

        const tokenA = generateAccessToken(adminA)

        const tokenB = generateAccessToken(adminB)


// ==================== TEST 1: OVERLAP PROTECTION ====================

        assert.equal(

            mergeIntervalDuration([

                [0, 1000],

                [500, 2000],

                [2500, 3500]
            ]),

            3000
        )

        assert.equal(

            mergeIntervalDuration([]),

            0
        )

        console.log(

            "[PASS] Overlapping trip time protection"
        )


// ==================== TEST 2: FLEET CALCULATIONS ====================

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

            "[PASS] Fleet availability, occupancy and load utilization accuracy"
        )


// ==================== TEST 3: FILTERING ====================

        const filtered = await request(

            tokenA,

            200,

            `?vehicleId=${vehicle._id}&vehicleType=${vehicle.vehicleType}&page=1&limit=1`
        )

        assert.equal(

            filtered.report.vehicles.length,

            1
        )

        assert.equal(

            filtered.report.vehicles[0].vehicleId,

            vehicle._id.toString()
        )

        await verifyReport(

            filtered.report,

            COMPANY_A
        )

        await request(

            tokenA,

            400,

            "?vehicleType=invalid"
        )

        await request(

            tokenA,

            400,

            "?limit=0"
        )

        console.log(

            "[PASS] Vehicle filtering, pagination and validation"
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

            `?vehicleId=${vehicle._id}`
        )

        await request(

            tokenA,

            400,

            `?companyId=${adminB.companyId}`
        )

        console.log(

            "[PASS] Authentication, RBAC and tenant isolation"
        )

        console.log("\nCompany A fleet utilization:")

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