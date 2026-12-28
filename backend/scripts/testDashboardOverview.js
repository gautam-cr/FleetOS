require("dotenv").config()

const mongoose = require("mongoose")
const assert = require("node:assert/strict")

const connect = require("../config/db")

const User = require("../models/userModel")
const Company = require("../models/companyModel")
const Driver = require("../models/driverModel")
const Vehicle = require("../models/vehicleModel")
const Delivery = require("../models/deliveryModel")
const Trip = require("../models/tripModel")

const {
    generateAccessToken
} = require("../utils/generateToken")


const COMPANY_A = "6b104797ecddcf8752e36ca4"

const BASE_URL =
    `http://localhost:${process.env.PORT || 5000}/api/analytics/overview`


// ==================== REQUEST HELPER ====================

const request = async (
    token,
    expectedStatus,
    query = ""
) => {

    const headers = {}

    if (token) {

        headers.Authorization =
            `Bearer ${token}`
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


// ==================== BREAKDOWN VALIDATION ====================

const sumBreakdown = breakdown => {

    const values = Object.values(breakdown)

    assert.ok(

        values.every(
            value =>
                Number.isSafeInteger(value) &&
                value >= 0
        )
    )

    return values.reduce(
        (total, value) => total + value,
        0
    )
}


// ==================== VERIFY DATABASE TOTALS ====================

const verifyTotals = async (
    overview,
    companyId
) => {

    assert.equal(

        overview.companyId,

        companyId.toString()
    )

    const filter = {
        companyId
    }

    const [

        userCount,

        driverCount,

        vehicleCount,

        deliveryCount,

        tripCount

    ] = await Promise.all([

        User.countDocuments(filter),

        Driver.countDocuments(filter),

        Vehicle.countDocuments(filter),

        Delivery.countDocuments(filter),

        Trip.countDocuments(filter)
    ])

    assert.equal(
        overview.users.total,
        userCount
    )

    assert.equal(
        overview.drivers.totalProfiles,
        driverCount
    )

    assert.equal(
        overview.vehicles.total,
        vehicleCount
    )

    assert.equal(
        overview.deliveries.total,
        deliveryCount
    )

    assert.equal(
        overview.trips.total,
        tripCount
    )

    const activeDriverUsers = await User.distinct(

        "_id",

        {

            companyId,

            role: "driver",

            isActive: true
        }
    )

    const activeDriverCount =
        await Driver.countDocuments({

            companyId,

            userId: {
                $in: activeDriverUsers
            }
        })

    assert.equal(

        overview.drivers.activeProfiles,

        activeDriverCount
    )

    const activeVehicleCount =
        await Vehicle.countDocuments({

            companyId,

            isActive: true
        })

    assert.equal(

        overview.vehicles.active,

        activeVehicleCount
    )

    assert.equal(

        sumBreakdown(
            overview.drivers.activeByAvailability
        ),

        overview.drivers.activeProfiles
    )

    assert.equal(

        sumBreakdown(
            overview.vehicles.activeByAvailability
        ),

        overview.vehicles.active
    )

    assert.equal(

        sumBreakdown(
            overview.deliveries.byStatus
        ),

        overview.deliveries.total
    )

    assert.equal(

        sumBreakdown(
            overview.trips.byStatus
        ),

        overview.trips.total
    )

    assert.equal(

        sumBreakdown(
            overview.alerts.byStatus
        ),

        overview.alerts.total
    )

    assert.equal(

        sumBreakdown(
            overview.alerts.activeBySeverity
        ),

        overview.alerts.unresolved
    )
}


// ==================== MAIN TEST ====================

const runTests = async () => {

    try {

        if (process.env.NODE_ENV === "production") {

            throw new Error(
                "Do not run this development test in production"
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

        const dispatcher = await User.findOne({

            companyId: COMPANY_A,

            role: "dispatcher",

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

        assert.ok(dispatcher, "Dispatcher not found")

        assert.ok(driver, "Driver not found")

        const tokenA = generateAccessToken(adminA)

        const tokenB = generateAccessToken(adminB)


// ==================== TEST 1: DASHBOARD ACCURACY ====================

        const responseA = await request(

            tokenA,

            200
        )

        assert.equal(responseA.success, true)

        await verifyTotals(

            responseA.overview,

            COMPANY_A
        )

        console.log(

            "[PASS] Dashboard totals and resource breakdowns"
        )


// ==================== TEST 2: TODAY METRICS ====================

        const overview = responseA.overview

        const startAt = new Date(
            overview.today.startAt
        )

        const endAt = new Date(
            overview.today.endExclusiveAt
        )

        const asOf = new Date(
            overview.generatedAt
        )

        const localStart = new Date(

            startAt.getTime() + 330 * 60 * 1000
        )

        assert.equal(

            localStart.toISOString().slice(11),

            "00:00:00.000Z"
        )

        assert.equal(

            endAt.getTime() - startAt.getTime(),

            86400000
        )

        const deliveredToday =
            await Delivery.countDocuments({

                companyId: COMPANY_A,

                status: "delivered",

                deliveredAt: {

                    $gte: startAt,

                    $lt: endAt,

                    $lte: asOf
                }
            })

        assert.equal(

            overview.deliveries.deliveredToday,

            deliveredToday
        )

        console.log(

            "[PASS] Indian Standard Time and daily statistics"
        )


// ==================== TEST 3: RBAC ====================

        await request(null, 401)

        await request(

            generateAccessToken(driver),

            403
        )

        await request(

            generateAccessToken(dispatcher),

            200
        )

        console.log(

            "[PASS] Authentication and management role restrictions"
        )


// ==================== TEST 4: TENANT ISOLATION ====================

        const responseB = await request(

            tokenB,

            200
        )

        await verifyTotals(

            responseB.overview,

            adminB.companyId
        )

        await request(

            tokenA,

            400,

            `?companyId=${adminB.companyId}`
        )

        console.log(

            "[PASS] Tenant isolation and company ID injection rejection"
        )

        console.log(

            "\nCompany A dashboard overview:"
        )

        console.log(

            JSON.stringify(responseA.overview, null, 2)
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