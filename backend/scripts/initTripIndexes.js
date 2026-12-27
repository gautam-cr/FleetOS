
require("dotenv").config()

const mongoose = require("mongoose")

const assert = require("node:assert/strict")

const Trip = require("../models/tripModel")

const generateTripNumber = require(
    "../utils/generateTripNumber"
)


// ==================== TEST TRIP DATA ====================

const createTestTripData = () => {

    const scheduledStartAt = new Date(
        Date.now() + 60 * 60 * 1000
    )

    const expectedEndAt = new Date(
        Date.now() + 5 * 60 * 60 * 1000
    )

    const userId =
        new mongoose.Types.ObjectId()

    return {

        companyId:
            new mongoose.Types.ObjectId(),

        tripNumber:
            generateTripNumber(),

        driverId:
            new mongoose.Types.ObjectId(),

        vehicleId:
            new mongoose.Types.ObjectId(),

        deliveryIds: [

            new mongoose.Types.ObjectId(),

            new mongoose.Types.ObjectId()
        ],

        totalWeightKg: 150,

        vehicleCapacityKg: 800,

        scheduledStartAt,

        expectedEndAt,

        createdBy: userId,

        statusHistory: [

            {
                status: "assigned",

                changedBy: userId,

                changedAt: new Date(),

                remarks: "Trip assigned"
            }
        ]
    }
}


// ==================== INITIALIZE TRIP INDEXES ====================

const initializeTrip = async () => {

    try {

        if (!process.env.CONNECTION_STRING) {

            throw new Error(
                "CONNECTION_STRING is missing"
            )
        }


        await mongoose.connect(
            process.env.CONNECTION_STRING
        )

        console.log(
            "Database connected successfully"
        )


        // Initialize collection and indexes.

        await Trip.init()

        await Trip.createIndexes()

        const indexes =
            await Trip.collection.indexes()


        // Expected database indexes.

        const expectedIndexes = [

            {
                key: { tripNumber: 1 },
                unique: true
            },

            {
                key: {
                    companyId: 1,
                    createdAt: -1,
                    _id: -1
                }
            },

            {
                key: {
                    companyId: 1,
                    status: 1,
                    createdAt: -1
                }
            },

            {
                key: {
                    companyId: 1,
                    driverId: 1,
                    createdAt: -1
                }
            },

            {
                key: {
                    companyId: 1,
                    vehicleId: 1,
                    createdAt: -1
                }
            },

            {
                key: {
                    companyId: 1,
                    deliveryIds: 1,
                    createdAt: -1
                }
            },

            {
                key: {
                    companyId: 1,
                    scheduledStartAt: 1
                }
            },

            {
                key: {
                    companyId: 1,
                    driverId: 1
                },

                unique: true,

                partialFilterExpression: {
                    isActive: true
                }
            },

            {
                key: {
                    companyId: 1,
                    vehicleId: 1
                },

                unique: true,

                partialFilterExpression: {
                    isActive: true
                }
            },

            {
                key: {
                    companyId: 1,
                    deliveryIds: 1
                },

                unique: true,

                partialFilterExpression: {
                    isActive: true
                }
            }
        ]


        // Verify every expected index.

        for (const expected of expectedIndexes) {

            const exists = indexes.some(index => {

                const sameKey =

                    JSON.stringify(index.key) ===

                    JSON.stringify(expected.key)

                const sameUnique =

                    !expected.unique ||

                    index.unique === true

                const samePartial =

                    !expected.partialFilterExpression ||

                    JSON.stringify(
                        index.partialFilterExpression
                    ) ===

                    JSON.stringify(
                        expected.partialFilterExpression
                    )

                return sameKey &&
                    sameUnique &&
                    samePartial
            })

            assert.ok(

                exists,

                "Missing or incorrect index: " +
                JSON.stringify(expected)
            )
        }

        console.log(
            "PASS: All 10 required trip indexes verified"
        )


        // ==================== VALID MODEL ====================

        const validTrip = new Trip(
            createTestTripData()
        )

        await validTrip.validate()

        assert.equal(
            validTrip.status,
            "assigned"
        )

        assert.equal(
            validTrip.isActive,
            true
        )

        assert.equal(
            validTrip.deliveryIds.length,
            2
        )

        assert.match(

            validTrip.tripNumber,

            /^TRP-\d{8}-[A-F0-9]{16}$/
        )

        console.log(
            "PASS: Valid trip and default values"
        )


        // ==================== CAPACITY VALIDATION ====================

        const overloadedTrip = new Trip({

            ...createTestTripData(),

            totalWeightKg: 900,

            vehicleCapacityKg: 800
        })

        await assert.rejects(

            overloadedTrip.validate(),

            error => Boolean(
                error.errors?.totalWeightKg
            )
        )

        console.log(
            "PASS: Overloaded trip rejected"
        )


        // ==================== DUPLICATE DELIVERIES ====================

        const deliveryId =
            new mongoose.Types.ObjectId()

        const duplicateDeliveryTrip = new Trip({

            ...createTestTripData(),

            deliveryIds: [
                deliveryId,
                deliveryId
            ]
        })

        await assert.rejects(

            duplicateDeliveryTrip.validate(),

            error => Boolean(
                error.errors?.deliveryIds
            )
        )

        console.log(
            "PASS: Duplicate deliveries rejected"
        )


        // ==================== INVALID SCHEDULE ====================

        const invalidScheduleTrip = new Trip({

            ...createTestTripData(),

            scheduledStartAt:
                new Date(Date.now() + 7200000),

            expectedEndAt:
                new Date(Date.now() + 3600000)
        })

        await assert.rejects(

            invalidScheduleTrip.validate(),

            error => Boolean(
                error.errors?.expectedEndAt
            )
        )

        console.log(
            "PASS: Invalid trip schedule rejected"
        )


        // ==================== INVALID RESERVATION ====================

        const invalidReservationTrip = new Trip({

            ...createTestTripData(),

            status: "assigned",

            isActive: false
        })

        await assert.rejects(

            invalidReservationTrip.validate(),

            error => Boolean(
                error.errors?.isActive
            )
        )

        console.log(
            "PASS: Invalid active reservation rejected"
        )


        // ==================== INVALID ODOMETER ====================

        const invalidOdometerTrip = new Trip({

            ...createTestTripData(),

            startOdometerKm: 13000,

            endOdometerKm: 12900
        })

        await assert.rejects(

            invalidOdometerTrip.validate(),

            error => Boolean(
                error.errors?.endOdometerKm
            )
        )

        console.log(
            "PASS: Invalid odometer readings rejected"
        )


        console.log(
            "\nPhase 9.1 completed successfully"
        )

        console.log(
            "No test trip documents were inserted"
        )

    } catch (error) {

        console.error(

            "Phase 9.1 failed:",

            error.message
        )

        process.exitCode = 1

    } finally {

        await mongoose.disconnect()
    }
}


// ==================== EXECUTE ====================

initializeTrip()
