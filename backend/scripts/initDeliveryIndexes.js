
require("dotenv").config()

const mongoose = require("mongoose")
const assert = require("node:assert/strict")
const Delivery = require("../models/deliveryModel")

const initializeDelivery = async () => {

    try {

        if (!process.env.CONNECTION_STRING) {

            throw new Error(
                "CONNECTION_STRING is missing"
            )
        }

        await mongoose.connect(
            process.env.CONNECTION_STRING
        )

        console.log("Database connected")


        // ==================== INITIALIZE COLLECTION ====================

        await Delivery.init()

        await Delivery.createIndexes()

        console.log("Delivery collection initialized")

        const indexes = await Delivery.collection.indexes()

        console.log("\nDelivery indexes:")

        indexes.forEach(index => {

            console.log(
                index.name,
                JSON.stringify(index.key),
                index.unique ? "(unique)" : ""
            )
        })


        // ==================== VERIFY INDEXES ====================

        const expectedIndexes = [
            { trackingNumber: 1 },
            { companyId: 1, createdAt: -1, _id: -1 },
            { companyId: 1, status: 1, createdAt: -1 },
            { companyId: 1, customerId: 1, createdAt: -1 },
            { companyId: 1, assignedDriver: 1, status: 1 },
            { companyId: 1, assignedVehicle: 1, status: 1 },
            { companyId: 1, status: 1, scheduledPickupAt: 1 },
            { companyId: 1, priority: 1, createdAt: -1 }
        ]

        for (const expectedIndex of expectedIndexes) {

            const found = indexes.some(index =>
                JSON.stringify(index.key) ===
                JSON.stringify(expectedIndex)
            )

            assert.ok(
                found,
                "Missing index: " +
                JSON.stringify(expectedIndex)
            )
        }

        const trackingIndex = indexes.find(index =>
            index.key.trackingNumber === 1 &&
            Object.keys(index.key).length === 1
        )

        assert.ok(
            trackingIndex && trackingIndex.unique === true,
            "Tracking number unique index is missing"
        )

        console.log("\nTEST 1 PASSED: Delivery indexes verified")


        // ==================== VALID SCHEMA TEST ====================

        const scheduledPickupAt = new Date(
            Date.now() + 3600000
        )

        const expectedDeliveryAt = new Date(
            Date.now() + 7200000
        )

        const testDelivery = new Delivery({

            companyId: new mongoose.Types.ObjectId(),

            trackingNumber: "FOS-SCHEMA-TEST-001",

            customerId: new mongoose.Types.ObjectId(),

            createdBy: new mongoose.Types.ObjectId(),

            pickupAddress: {
                contactName: "Test Sender",
                contactPhone: "9000000001",
                addressLine: "Test Pickup Address",
                city: "Aluva",
                postalCode: "683101",

                location: {
                    type: "Point",
                    coordinates: [76.35, 10.1]
                }
            },

            deliveryAddress: {
                contactName: "Test Receiver",
                contactPhone: "9000000002",
                addressLine: "Test Delivery Address",
                city: "Ernakulam",
                postalCode: "682011"
            },

            packageDetails: {
                description: "Test Electronics Package",
                weightKg: 5,
                quantity: 1
            },

            scheduledPickupAt,
            expectedDeliveryAt
        })

        await testDelivery.validate()

        assert.equal(testDelivery.status, "created")
        assert.equal(testDelivery.priority, "normal")
        assert.equal(testDelivery.assignedDriver, null)
        assert.equal(testDelivery.assignedVehicle, null)


        // ==================== INVALID SCHEMA TEST ====================

        testDelivery.packageDetails.weightKg = -5

        testDelivery.pickupAddress.location.coordinates = [
            200, 100
        ]

        testDelivery.expectedDeliveryAt = new Date(
            scheduledPickupAt.getTime() - 3600000
        )

        await assert.rejects(
            () => testDelivery.validate(),

            error => {

                return error.name === "ValidationError" &&
                    Boolean(error.errors[
                        "packageDetails.weightKg"
                    ]) &&
                    Boolean(error.errors[
                        "pickupAddress.location.coordinates"
                    ]) &&
                    Boolean(error.errors[
                        "expectedDeliveryAt"
                    ])
            }
        )

        console.log(
            "TEST 2 PASSED: Schema defaults and validation verified"
        )

        console.log("\nAll Phase 8.1 tests passed")

        console.log("No delivery records were inserted")

    } catch (error) {

        console.error(
            "Delivery initialization failed:",
            error.message
        )

        process.exitCode = 1

    } finally {

        await mongoose.disconnect()
    }
}

initializeDelivery()
