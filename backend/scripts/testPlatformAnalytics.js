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

    `http://localhost:${process.env.PORT || 5000}/api/analytics`

const TENANT_ROLES = [

    "company_admin",

    "dispatcher",

    "driver",

    "customer"
]


// ==================== HTTP HELPER ====================

const request = async (

    path,

    token,

    expectedStatus
) => {

    const headers = {}

    if (token) {

        headers.Authorization = `Bearer ${token}`
    }

    const response = await fetch(

        `${BASE_URL}${path}`,

        {

            headers,

            signal: AbortSignal.timeout(30000)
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


// ==================== VERIFY AGGREGATE METRICS ====================

const verifyMetrics = async (metrics, companyIds) => {

    const filter = {

        companyId: {

            $in: companyIds
        }
    }

    const [

        users,

        activeUsers,

        drivers,

        vehicles,

        activeVehicles,

        deliveries,

        trips

    ] = await Promise.all([

        User.countDocuments({

            ...filter,

            role: {

                $in: TENANT_ROLES
            }
        }),

        User.countDocuments({

            ...filter,

            role: {

                $in: TENANT_ROLES
            },

            isActive: true
        }),

        Driver.countDocuments(filter),

        Vehicle.countDocuments(filter),

        Vehicle.countDocuments({

            ...filter,

            isActive: true
        }),

        Delivery.countDocuments(filter),

        Trip.countDocuments(filter)
    ])

    assert.equal(

        metrics.users.total,

        users
    )

    assert.equal(

        metrics.users.activeAccountFlags,

        activeUsers
    )

    assert.equal(

        metrics.drivers.totalProfiles,

        drivers
    )

    assert.equal(

        metrics.vehicles.total,

        vehicles
    )

    assert.equal(

        metrics.vehicles.active,

        activeVehicles
    )

    assert.equal(

        metrics.deliveries.total,

        deliveries
    )

    assert.equal(

        metrics.trips.total,

        trips
    )

    const sum = object =>

        Object.values(object).reduce(

            (total, value) => total + value,

            0
        )

    assert.equal(

        sum(metrics.users.byRole),

        metrics.users.total
    )

    assert.equal(

        sum(metrics.vehicles.activeByAvailability),

        metrics.vehicles.active
    )

    assert.equal(

        sum(metrics.deliveries.byStatus),

        metrics.deliveries.total
    )

    assert.equal(

        sum(metrics.trips.byStatus),

        metrics.trips.total
    )

    assert.equal(

        sum(metrics.alerts.byStatus),

        metrics.alerts.total
    )

    assert.equal(

        metrics.alerts.unresolved,

        metrics.alerts.byStatus.open +

        metrics.alerts.byStatus.acknowledged
    )

    assert.ok(

        metrics.alerts.criticalUnresolved <=

        metrics.alerts.unresolved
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


// ==================== FIND TEST ACCOUNTS ====================

        const superAdmin = await User.findOne({

            role: "super_admin",

            companyId: null,

            isActive: true
        })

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

        assert.ok(

            superAdmin,

            "Active Super Admin not found"
        )

        assert.ok(adminA, "Company Admin A not found")

        assert.ok(dispatcher, "Dispatcher not found")

        assert.ok(driver, "Driver not found")

        const superToken = generateAccessToken(

            superAdmin
        )


// ==================== TEST 1: PLATFORM OVERVIEW ====================

        const response = await request(

            "/platform/overview",

            superToken,

            200
        )

        assert.equal(

            response.success,

            true
        )

        const overview = response.overview

        const companies = await Company.find({})

            .select("isActive")

            .lean()

        const activeCompanies = companies.filter(

            company => company.isActive === true
        )

        assert.equal(

            overview.companies.total,

            companies.length
        )

        assert.equal(

            overview.companies.active,

            activeCompanies.length
        )

        await verifyMetrics(

            overview.metrics,

            companies.map(company => company._id)
        )

        assert.equal(

            overview.accountAccess.enabledTenantAccounts +

            overview.accountAccess.activeAccountFlagsInInactiveCompanies,

            overview.metrics.users.activeAccountFlags
        )

        console.log(

            "[PASS] Platform-wide company, user, driver and operational totals"
        )


// ==================== TEST 2: COMPANY ANALYTICS ====================

        const list = await request(

            "/platform/companies?status=active&page=1&limit=1",

            superToken,

            200
        )

        assert.equal(

            list.pagination.totalCompanies,

            activeCompanies.length
        )

        assert.equal(

            list.companies.length,

            1
        )

        assert.equal(

            list.companies[0].isActive,

            true
        )

        const detail = await request(

            `/platform/companies/${COMPANY_A}`,

            superToken,

            200
        )

        assert.equal(

            detail.company.companyId,

            COMPANY_A
        )

        await verifyMetrics(

            detail.company.metrics,

            [new mongoose.Types.ObjectId(COMPANY_A)]
        )

        for (const field of [

            "email",

            "phone",

            "address",

            "gstNumber"

        ]) {

            assert.equal(

                Object.hasOwn(detail.company, field),

                false
            )
        }

        const search = await request(

            `/platform/companies?search=${encodeURIComponent(detail.company.name)}`,

            superToken,

            200
        )

        assert.ok(

            search.companies.some(

                company =>

                    company.companyId === COMPANY_A
            )
        )

        console.log(

            "[PASS] Company summaries, filtering, pagination and data minimization"
        )


// ==================== TEST 3: PLATFORM SECURITY ====================

        await request(

            "/platform/overview",

            null,

            401
        )

        for (const account of [

            adminA,

            dispatcher,

            driver
        ]) {

            await request(

                "/platform/overview",

                generateAccessToken(account),

                403
            )
        }

        await request(

            "/platform/companies",

            generateAccessToken(adminA),

            403
        )

        await request(

            `/platform/companies/${COMPANY_A}`,

            generateAccessToken(adminA),

            403
        )

        // Super Admin must not bypass tenant-only analytics.

        await request(

            "/overview",

            superToken,

            403
        )

        const tenantOverview = await request(

            "/overview",

            generateAccessToken(adminA),

            200
        )

        assert.equal(

            tenantOverview.overview.companyId,

            COMPANY_A
        )

        console.log(

            "[PASS] Super Admin RBAC and separation from existing tenant analytics"
        )


// ==================== TEST 4: INPUT VALIDATION ====================

        await request(

            "/platform/companies?status=invalid",

            superToken,

            400
        )

        await request(

            "/platform/companies?limit=0",

            superToken,

            400
        )

        await request(

            "/platform/companies/invalid",

            superToken,

            400
        )

        await request(

            `/platform/companies/${new mongoose.Types.ObjectId()}`,

            superToken,

            404
        )

        await request(

            `/platform/overview?companyId=${COMPANY_A}`,

            superToken,

            400
        )

        // Regex special characters must be treated literally.

        await request(

            "/platform/companies?search=%5B",

            superToken,

            200
        )

        console.log(

            "[PASS] Invalid filters, company IDs and unsupported query rejection"
        )

        console.log("\nFleetOS platform overview:")

        console.log(

            JSON.stringify(overview, null, 2)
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