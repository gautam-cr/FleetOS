
const mongoose = require("mongoose")

const Trip = require("../models/tripModel")
const Driver = require("../models/driverModel")
const Vehicle = require("../models/vehicleModel")
const Delivery = require("../models/deliveryModel")
const User = require("../models/userModel")
const Company = require("../models/companyModel")

const createError = require("../utils/createError")

const generateTripNumber = require(
    "../utils/generateTripNumber"
)

const {
    validateDispatchService
} = require("./dispatchServices")


// ==================== VERIFY ACCOUNT ====================

const verifyDispatchAccount = async (
    companyId,
    userId,
    session
) => {

    const company = await Company.findOne({
        _id: companyId,
        isActive: true
    })
        .session(session)
        .lean()

    if (!company) {
        throw createError(
            "Company is inactive",
            403
        )
    }

    const user = await User.findOne({
        _id: userId,
        companyId,
        isActive: true,
        role: {
            $in: [
                "company_admin",
                "dispatcher"
            ]
        }
    })
        .session(session)
        .select("_id")
        .lean()

    if (!user) {
        throw createError(
            "Dispatch account is inactive or unauthorized",
            403
        )
    }
}


// ==================== RESERVE DRIVER ====================

const reserveDriver = async (
    companyId,
    driverId,
    session
) => {

    const result = await Driver.updateOne(

        {
            _id: driverId,
            companyId,
            availabilityStatus: "available"
        },

        {
            $set: {
                availabilityStatus: "assigned"
            }
        },

        {
            session,
            runValidators: true
        }
    )

    if (result.modifiedCount !== 1) {

        throw createError(
            "Driver is no longer available",
            409
        )
    }
}


// ==================== RESERVE VEHICLE ====================

const reserveVehicle = async (
    companyId,
    vehicleId,
    driverId,
    session
) => {

    const result = await Vehicle.updateOne(

        {
            _id: vehicleId,
            companyId,
            isActive: true,
            availabilityStatus: "available",

            $or: [
                {
                    assignedDriver: null
                },
                {
                    assignedDriver: driverId
                }
            ]
        },

        {
            $set: {
                availabilityStatus: "assigned"
            }
        },

        {
            session,
            runValidators: true
        }
    )

    if (result.modifiedCount !== 1) {

        throw createError(
            "Vehicle is no longer available",
            409
        )
    }
}


// ==================== ASSIGN DELIVERIES ====================

const assignDeliveries = async (
    companyId,
    userId,
    deliveryIds,
    driverId,
    vehicleId,
    tripNumber,
    assignedAt,
    session
) => {

    const result = await Delivery.updateMany(

        {
            _id: {
                $in: deliveryIds
            },

            companyId,
            status: "created",
            assignedDriver: null,
            assignedVehicle: null
        },

        {
            $set: {

                status: "assigned",
                assignedDriver: driverId,
                assignedVehicle: vehicleId
            },

            $push: {

                statusHistory: {

                    status: "assigned",

                    changedBy: userId,

                    changedAt: assignedAt,

                    remarks:
                        `Assigned to trip ${tripNumber}`
                }
            }
        },

        {
            session,
            runValidators: true
        }
    )

    if (
        result.modifiedCount !==
        deliveryIds.length
    ) {

        throw createError(
            "One or more deliveries are no longer available",
            409
        )
    }
}


// ==================== CREATE TRIP ====================

const createTripService = async (
    companyId,
    userId,
    data
) => {

    const maxAttempts = 5

    for (
        let attempt = 1;
        attempt <= maxAttempts;
        attempt++
    ) {

        const tripNumber = generateTripNumber()

        const session = await mongoose.startSession()

        try {

            const result = await session.withTransaction(

                async () => {

                    // 1. Verify company and dispatch account.

                    await verifyDispatchAccount(
                        companyId,
                        userId,
                        session
                    )


                    // 2. Revalidate dispatch eligibility.

                    const eligibility =
                        await validateDispatchService(
                            companyId,
                            data,
                            session
                        )


                    const driverId =
                        eligibility.driver.driverId

                    const vehicleId =
                        eligibility.vehicle.vehicleId

                    const deliveryIds =
                        eligibility.deliveries.map(
                            delivery => delivery.deliveryId
                        )

                    const assignedAt = new Date()


                    // 3. Create trip document.

                    const trip = new Trip({

                        companyId,

                        tripNumber,

                        driverId,

                        vehicleId,

                        deliveryIds,

                        totalWeightKg:
                            eligibility.loadSummary
                                .totalWeightKg,

                        vehicleCapacityKg:
                            eligibility.loadSummary
                                .vehicleCapacityKg,

                        scheduledStartAt:
                            eligibility.schedule
                                .scheduledStartAt,

                        expectedEndAt:
                            eligibility.schedule
                                .expectedEndAt,

                        status: "assigned",

                        isActive: true,

                        notes: eligibility.notes,

                        createdBy: userId,

                        statusHistory: [

                            {
                                status: "assigned",

                                changedBy: userId,

                                changedAt: assignedAt,

                                remarks:
                                    "Trip created and resources reserved"
                            }
                        ]
                    })

                    await trip.save({
                        session
                    })


                    // 4. Reserve driver.

                    await reserveDriver(
                        companyId,
                        driverId,
                        session
                    )


                    // 5. Reserve vehicle.

                    await reserveVehicle(
                        companyId,
                        vehicleId,
                        driverId,
                        session
                    )


                    // 6. Assign deliveries.

                    await assignDeliveries(
                        companyId,
                        userId,
                        deliveryIds,
                        driverId,
                        vehicleId,
                        tripNumber,
                        assignedAt,
                        session
                    )


                    // 7. Prepare response.

                    return {

                        trip: trip.toObject(),

                        reservationSummary: {

                            driver: {

                                driverId,

                                name:
                                    eligibility.driver.name,

                                availabilityStatus:
                                    "assigned"
                            },

                            vehicle: {

                                vehicleId,

                                registrationNumber:
                                    eligibility.vehicle
                                        .registrationNumber,

                                availabilityStatus:
                                    "assigned"
                            },

                            deliveries:
                                eligibility.deliveries.map(

                                    delivery => ({

                                        deliveryId:
                                            delivery.deliveryId,

                                        trackingNumber:
                                            delivery.trackingNumber,

                                        status: "assigned"
                                    })
                                ),

                            loadSummary:
                                eligibility.loadSummary
                        }
                    }
                },

                {
                    readPreference: "primary",

                    readConcern: {
                        level: "snapshot"
                    },

                    writeConcern: {
                        w: "majority"
                    }
                }
            )


            // Transaction committed successfully.

            return result


        } catch (error) {

            // Do not retry an uncertain commit blindly.

            if (
                error.hasErrorLabel?.(
                    "UnknownTransactionCommitResult"
                )
            ) {

                throw createError(
                    `Trip creation outcome is uncertain. Check trip ${tripNumber} before retrying`,
                    503
                )
            }


            // Handle duplicate trip number.

            if (
                error.code === 11000 &&
                (
                    error.keyPattern?.tripNumber === 1 ||

                    Object.prototype.hasOwnProperty.call(
                        error.keyValue || {},
                        "tripNumber"
                    )
                )
            ) {

                if (attempt === maxAttempts) {

                    throw createError(
                        "Unable to generate a unique trip number",
                        503
                    )
                }

                continue
            }


            // Handle duplicate active reservations.

            if (error.code === 11000) {

                throw createError(
                    "Driver, vehicle or delivery already has an active trip reservation",
                    409
                )
            }

            throw error

        } finally {

            await session.endSession()
        }
    }
}


// ==================== EXPORT ====================

module.exports = {
    createTripService
}
