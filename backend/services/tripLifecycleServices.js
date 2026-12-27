
const mongoose = require("mongoose")

const Trip = require("../models/tripModel")
const Driver = require("../models/driverModel")
const Vehicle = require("../models/vehicleModel")
const Delivery = require("../models/deliveryModel")
const User = require("../models/userModel")
const Company = require("../models/companyModel")

const createError = require("../utils/createError")

const {
    getVehicleDocumentSummary
} = require("../utils/vehicleDocumentUtils")

const {
    validateObjectId,
    validateTripTransition,
    validateStartTrip,
    validatePickup
} = require("../utils/tripLifecycleUtils")


// ==================== RUN TRANSACTION ====================

const runTransaction = async operation => {

    const session = await mongoose.startSession()

    try {

        return await session.withTransaction(

            async () => {

                return await operation(session)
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

    } catch (error) {

        if (
            error.hasErrorLabel?.(
                "UnknownTransactionCommitResult"
            )
        ) {

            throw createError(
                "Operation outcome is uncertain. Retrieve the trip before retrying",
                503
            )
        }

        throw error

    } finally {

        await session.endSession()
    }
}


// ==================== VERIFY OPERATION ACCOUNT ====================

const verifyOperationAccount = async (
    companyId,
    userId,
    session
) => {

    const company = await Company.findOne({

        _id: companyId,

        isActive: true

    }).session(session).lean()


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
                "dispatcher",
                "driver"
            ]
        }

    })
        .select("_id role companyId")
        .session(session)
        .lean()


    if (!user) {

        throw createError(
            "Account is inactive or unauthorized",
            403
        )
    }

    return user
}


// ==================== GET AUTHORIZED TRIP ====================

const getAuthorizedTrip = async (
    companyId,
    userId,
    tripId,
    session
) => {

    const user = await verifyOperationAccount(

        companyId,

        userId,

        session
    )


    const filter = {

        _id: tripId,

        companyId
    }


    // Drivers can operate only their own trips.

    if (user.role === "driver") {

        const driver = await Driver.findOne({

            companyId,

            userId

        }).session(session).lean()


        if (!driver) {

            throw createError(
                "Driver profile not found",
                404
            )
        }

        filter.driverId = driver._id
    }


    const trip = await Trip.findOne(
        filter
    ).session(session)


    if (!trip) {

        throw createError(
            "Trip not found",
            404
        )
    }

    return trip
}


// ==================== IST DATE UTILITY ====================

const getISTDate = value => {

    return new Date(

        new Date(value).getTime() +
        330 * 60 * 1000

    ).toISOString().slice(0, 10)
}


// ==================== VERIFY RESERVED RESOURCES ====================

const verifyReservedResources = async (
    companyId,
    trip,
    expectedStatus,
    session
) => {

    const driver = await Driver.findOne({

        _id: trip.driverId,

        companyId

    }).session(session).lean()


    if (
        !driver ||
        driver.availabilityStatus !== expectedStatus
    ) {

        throw createError(
            "Driver reservation is inconsistent",
            409
        )
    }


    const driverUser = await User.findOne({

        _id: driver.userId,

        companyId,

        role: "driver",

        isActive: true

    })
        .select("_id")
        .session(session)
        .lean()


    if (!driverUser) {

        throw createError(
            "Assigned driver account is inactive or invalid",
            409
        )
    }


    const vehicle = await Vehicle.findOne({

        _id: trip.vehicleId,

        companyId,

        isActive: true

    }).session(session).lean()


    if (
        !vehicle ||
        vehicle.availabilityStatus !== expectedStatus
    ) {

        throw createError(
            "Vehicle reservation is inconsistent",
            409
        )
    }


    if (
        vehicle.assignedDriver &&
        String(vehicle.assignedDriver) !==
        String(driver._id)
    ) {

        throw createError(
            "Vehicle is paired with another driver",
            409
        )
    }


    return {

        driver,

        vehicle
    }
}


// ==================== VERIFY START ELIGIBILITY ====================

const verifyStartEligibility = (
    driver,
    vehicle,
    trip,
    startedAt
) => {

    const requiredThrough = getISTDate(

        Math.max(

            startedAt.getTime(),

            new Date(
                trip.expectedEndAt
            ).getTime()
        )
    )


    const licenseExpiry = new Date(
        driver.licenseExpiry
    )


    if (
        !driver.licenseExpiry ||
        !Number.isFinite(licenseExpiry.getTime()) ||
        licenseExpiry.toISOString().slice(0, 10) <
            requiredThrough ||
        !driver.licenseCategories?.length
    ) {

        throw createError(
            "Assigned driver's license is invalid or expired",
            409
        )
    }


    const documentSummary =
        getVehicleDocumentSummary(vehicle)


    if (!documentSummary.isDocumentEligible) {

        throw createError(
            "Vehicle documents are not eligible",
            409
        )
    }


    for (
        const documentType of
        documentSummary.requiredDocuments
    ) {

        const expiry =
            vehicle.documents?.[documentType]?.expiryDate

        const expiryDate = new Date(expiry)

        if (
            !expiry ||
            !Number.isFinite(expiryDate.getTime()) ||
            expiryDate.toISOString().slice(0, 10) <
                requiredThrough
        ) {

            throw createError(
                `Vehicle ${documentType} expires before the required trip end date`,
                409
            )
        }
    }


    if (
        !Number.isFinite(vehicle.loadCapacityKg) ||
        vehicle.loadCapacityKg < trip.totalWeightKg
    ) {

        throw createError(
            "Vehicle capacity is insufficient",
            409
        )
    }
}


// ==================== START TRIP ====================

const startTripService = async (
    companyId,
    userId,
    tripId,
    data
) => {

    validateObjectId(
        tripId,
        "trip ID"
    )


    const {

        startOdometerKm,

        remarks

    } = validateStartTrip(data)


    return await runTransaction(async session => {

        // 1. Retrieve authorized trip.

        const trip = await getAuthorizedTrip(

            companyId,

            userId,

            tripId,

            session
        )


        // 2. Validate lifecycle transition.

        validateTripTransition(

            trip.status,

            "in_progress"
        )


        if (!trip.isActive) {

            throw createError(
                "Trip is not active",
                409
            )
        }


        // 3. Verify reserved resources.

        const {

            driver,

            vehicle

        } = await verifyReservedResources(

            companyId,

            trip,

            "assigned",

            session
        )


        const startedAt = new Date()


        verifyStartEligibility(

            driver,

            vehicle,

            trip,

            startedAt
        )


        // 4. Validate odometer.

        if (
            startOdometerKm <
            vehicle.odometerKm
        ) {

            throw createError(
                "Start odometer cannot be lower than the current vehicle odometer",
                400
            )
        }


        // 5. Verify all reserved deliveries.

        const deliveryCount =
            await Delivery.countDocuments({

                _id: {
                    $in: trip.deliveryIds
                },

                companyId,

                status: "assigned",

                assignedDriver: trip.driverId,

                assignedVehicle: trip.vehicleId

            }).session(session)


        if (
            deliveryCount !==
            trip.deliveryIds.length
        ) {

            throw createError(
                "One or more delivery reservations are inconsistent",
                409
            )
        }


        // 6. Update trip.

        trip.status = "in_progress"

        trip.startedAt = startedAt

        trip.startOdometerKm = startOdometerKm

        trip.statusHistory.push({

            status: "in_progress",

            changedBy: userId,

            changedAt: startedAt,

            remarks:
                remarks || "Trip started"
        })


        await trip.save({
            session
        })


        // 7. Update driver.

        const driverResult = await Driver.updateOne(

            {

                _id: trip.driverId,

                companyId,

                availabilityStatus: "assigned"
            },

            {

                $set: {
                    availabilityStatus: "on_trip"
                }
            },

            {

                session,

                runValidators: true
            }
        )


        if (driverResult.modifiedCount !== 1) {

            throw createError(
                "Driver status has changed",
                409
            )
        }


        // 8. Update vehicle.

        const vehicleResult =
            await Vehicle.updateOne(

                {

                    _id: trip.vehicleId,

                    companyId,

                    isActive: true,

                    availabilityStatus: "assigned",

                    odometerKm: {
                        $lte: startOdometerKm
                    }
                },

                {

                    $set: {

                        availabilityStatus: "on_trip",

                        odometerKm: startOdometerKm
                    }
                },

                {

                    session,

                    runValidators: true
                }
            )


        if (vehicleResult.modifiedCount !== 1) {

            throw createError(
                "Vehicle status or odometer has changed",
                409
            )
        }


        // Deliveries remain assigned until collected.

        return {

            trip: trip.toObject(),

            executionSummary: {

                driver: {

                    driverId: trip.driverId,

                    availabilityStatus: "on_trip"
                },

                vehicle: {

                    vehicleId: trip.vehicleId,

                    availabilityStatus: "on_trip",

                    odometerKm: startOdometerKm
                },

                pendingPickups:
                    trip.deliveryIds.length
            }
        }
    })
}


// ==================== PICKUP DELIVERY ====================

const pickupDeliveryService = async (
    companyId,
    userId,
    tripId,
    deliveryId,
    data
) => {

    validateObjectId(
        tripId,
        "trip ID"
    )

    validateObjectId(
        deliveryId,
        "delivery ID"
    )


    const {
        remarks
    } = validatePickup(data)


    return await runTransaction(async session => {

        // 1. Retrieve authorized trip.

        const trip = await getAuthorizedTrip(

            companyId,

            userId,

            tripId,

            session
        )


        // 2. Trip must be in progress.

        if (
            trip.status !== "in_progress" ||
            !trip.isActive ||
            !trip.startedAt
        ) {

            throw createError(
                "Trip must be in progress before pickup",
                409
            )
        }


        // 3. Verify delivery belongs to trip.

        const belongsToTrip = trip.deliveryIds.some(

            id => id.equals(deliveryId)
        )


        if (!belongsToTrip) {

            throw createError(
                "Delivery not found in this trip",
                404
            )
        }


        // 4. Verify operational resources.

        await verifyReservedResources(

            companyId,

            trip,

            "on_trip",

            session
        )


        // 5. Retrieve delivery.

        const delivery = await Delivery.findOne({

            _id: deliveryId,

            companyId,

            assignedDriver: trip.driverId,

            assignedVehicle: trip.vehicleId

        }).session(session).lean()


        if (!delivery) {

            throw createError(
                "Delivery reservation not found",
                404
            )
        }


        if (
            delivery.status !== "assigned" ||
            delivery.pickedUpAt
        ) {

            throw createError(
                "Delivery is not eligible for pickup",
                409
            )
        }


        const pickedUpAt = new Date()


        if (
            pickedUpAt.getTime() <
            new Date(trip.startedAt).getTime()
        ) {

            throw createError(
                "Pickup cannot occur before trip start",
                409
            )
        }


        // 6. Coordinate concurrent trip operations.
        // Increment the trip version within this transaction.

        const tripResult = await Trip.updateOne(

            {

                _id: trip._id,

                companyId,

                status: "in_progress",

                isActive: true,

                __v: trip.__v
            },

            {

                $inc: {
                    __v: 1
                }
            },

            {
                session
            }
        )


        if (tripResult.modifiedCount !== 1) {

            throw createError(
                "Trip has changed. Please try again",
                409
            )
        }


        // 7. Update delivery status and history.

        const updatedDelivery =
            await Delivery.findOneAndUpdate(

                {

                    _id: deliveryId,

                    companyId,

                    status: "assigned",

                    pickedUpAt: null,

                    assignedDriver: trip.driverId,

                    assignedVehicle: trip.vehicleId
                },

                {

                    $set: {

                        status: "in_transit",

                        pickedUpAt
                    },

                    $push: {

                        statusHistory: {

                            status: "in_transit",

                            changedBy: userId,

                            changedAt: pickedUpAt,

                            remarks:
                                remarks ||
                                `Picked up for trip ${trip.tripNumber}`
                        }
                    }
                },

                {

                    session,

                    returnDocument: "after",

                    runValidators: true
                }

            ).lean()


        if (!updatedDelivery) {

            throw createError(
                "Delivery status has changed",
                409
            )
        }


        // 8. Calculate remaining pickups.

        const pendingPickups =
            await Delivery.countDocuments({

                _id: {
                    $in: trip.deliveryIds
                },

                companyId,

                status: "assigned"

            }).session(session)


        return {

            tripId: trip._id,

            tripNumber: trip.tripNumber,

            tripStatus: trip.status,

            delivery: updatedDelivery,

            pickupSummary: {

                totalDeliveries:
                    trip.deliveryIds.length,

                pendingPickups,

                allDeliveriesPickedUp:
                    pendingPickups === 0
            }
        }
    })
}


// ==================== EXPORT ====================

module.exports = {

    startTripService,

    pickupDeliveryService
}
