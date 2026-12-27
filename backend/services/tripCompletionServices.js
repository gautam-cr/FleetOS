
const mongoose = require("mongoose")

const Trip = require("../models/tripModel")
const Driver = require("../models/driverModel")
const Vehicle = require("../models/vehicleModel")
const Delivery = require("../models/deliveryModel")
const User = require("../models/userModel")
const Company = require("../models/companyModel")

const createError = require("../utils/createError")

const {
    validateObjectId,
    validateFields,
    validateRemarks,
    validateOdometer,
    validateTripTransition
} = require("../utils/tripLifecycleUtils")

const {
    getVehicleDocumentSummary
} = require("../utils/vehicleDocumentUtils")


// ==================== RUN TRANSACTION ====================

const runTransaction = async operation => {

    const session = await mongoose.startSession()

    try {

        return await session.withTransaction(

            () => operation(session),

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


// ==================== GET AUTHORIZED TRIP ====================

const getAuthorizedTrip = async (
    companyId,
    userId,
    tripId,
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

    }).session(session).lean()

    if (!user) {

        throw createError(
            "Account is inactive or unauthorized",
            403
        )
    }


    const filter = {

        _id: tripId,

        companyId
    }


    if (user.role === "driver") {

        const driver = await Driver.findOne({

            userId,

            companyId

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

    if (
        trip.status !== "in_progress" ||
        !trip.isActive ||
        !trip.startedAt
    ) {

        throw createError(
            "Trip must be in progress",
            409
        )
    }

    return trip
}


// ==================== GET OPERATIONAL RESOURCES ====================

const getOperationalResources = async (
    companyId,
    trip,
    session
) => {

    const driver = await Driver.findOne({

        _id: trip.driverId,

        companyId,

        availabilityStatus: "on_trip"

    }).session(session).lean()


    if (!driver) {

        throw createError(
            "Driver reservation is inconsistent",
            409
        )
    }


    const vehicle = await Vehicle.findOne({

        _id: trip.vehicleId,

        companyId,

        availabilityStatus: "on_trip"

    }).session(session).lean()


    if (!vehicle) {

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


// ==================== COORDINATE TRIP OPERATIONS ====================

const lockTripOperation = async (
    companyId,
    trip,
    session
) => {

    const result = await Trip.updateOne(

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


    if (result.modifiedCount !== 1) {

        throw createError(
            "Trip has changed. Please try again",
            409
        )
    }
}


// ==================== DELIVERY PROGRESS ====================

const getDeliveryProgress = async (
    companyId,
    trip,
    session
) => {

    const deliveries = await Delivery.find({

        _id: {
            $in: trip.deliveryIds
        },

        companyId,

        assignedDriver: trip.driverId,

        assignedVehicle: trip.vehicleId

    })
        .select("status")
        .session(session)
        .lean()


    if (
        deliveries.length !==
        trip.deliveryIds.length
    ) {

        throw createError(
            "Delivery reservations are inconsistent",
            409
        )
    }


    const deliveredCount = deliveries.filter(

        delivery =>
            delivery.status === "delivered"

    ).length


    return {

        totalDeliveries:
            trip.deliveryIds.length,

        deliveredCount,

        remainingDeliveries:
            trip.deliveryIds.length -
            deliveredCount,

        allDeliveriesCompleted:
            deliveredCount ===
            trip.deliveryIds.length
    }
}


// ==================== UPDATE DELIVERY LIFECYCLE ====================

const updateDeliveryLifecycle = async (
    companyId,
    userId,
    tripId,
    deliveryId,
    data,
    nextStatus
) => {

    validateObjectId(
        tripId,
        "trip ID"
    )

    validateObjectId(
        deliveryId,
        "delivery ID"
    )

    validateFields(data, [
        "remarks"
    ])

    const remarks = validateRemarks(
        data.remarks
    )


    return await runTransaction(async session => {

        const trip = await getAuthorizedTrip(

            companyId,

            userId,

            tripId,

            session
        )


        const belongsToTrip = trip.deliveryIds.some(

            id => id.equals(deliveryId)
        )


        if (!belongsToTrip) {

            throw createError(
                "Delivery not found in this trip",
                404
            )
        }


        await getOperationalResources(

            companyId,

            trip,

            session
        )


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


        const isArrival =
            nextStatus === "arrived"


        const expectedStatus = isArrival

            ? "in_transit"

            : "arrived"


        if (
            delivery.status !== expectedStatus
        ) {

            throw createError(

                `Cannot change delivery status from ${delivery.status} to ${nextStatus}`,

                409
            )
        }


        const timestampField = isArrival

            ? "arrivedAt"

            : "deliveredAt"


        const previousTimestamp = isArrival

            ? delivery.pickedUpAt

            : delivery.arrivedAt


        const changedAt = new Date()


        if (
            !delivery.pickedUpAt ||
            !previousTimestamp ||
            delivery[timestampField] ||
            !Number.isFinite(
                new Date(previousTimestamp).getTime()
            ) ||
            changedAt.getTime() <
                new Date(previousTimestamp).getTime() ||
            new Date(delivery.pickedUpAt).getTime() <
                new Date(trip.startedAt).getTime() ||
            new Date(previousTimestamp).getTime() <
                new Date(delivery.pickedUpAt).getTime()
        ) {

            throw createError(
                "Delivery lifecycle timestamps are inconsistent",
                409
            )
        }


        await lockTripOperation(

            companyId,

            trip,

            session
        )


        const updatedDelivery =
            await Delivery.findOneAndUpdate(

                {
                    _id: deliveryId,

                    companyId,

                    status: expectedStatus,

                    assignedDriver: trip.driverId,

                    assignedVehicle: trip.vehicleId,

                    [timestampField]: null
                },

                {
                    $set: {

                        status: nextStatus,

                        [timestampField]: changedAt
                    },

                    $push: {

                        statusHistory: {

                            status: nextStatus,

                            changedBy: userId,

                            changedAt,

                            remarks: remarks || (

                                isArrival

                                    ? "Arrived at delivery destination"

                                    : "Delivery completed successfully"
                            )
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


        const deliveryProgress =
            await getDeliveryProgress(

                companyId,

                trip,

                session
            )


        return {

            tripId: trip._id,

            tripNumber: trip.tripNumber,

            tripStatus: trip.status,

            delivery: updatedDelivery,

            deliveryProgress
        }
    })
}


// ==================== ARRIVE AT DESTINATION ====================

const arriveDeliveryService = async (
    companyId,
    userId,
    tripId,
    deliveryId,
    data
) => {

    return await updateDeliveryLifecycle(

        companyId,

        userId,

        tripId,

        deliveryId,

        data,

        "arrived"
    )
}


// ==================== COMPLETE DELIVERY ====================

const completeDeliveryService = async (
    companyId,
    userId,
    tripId,
    deliveryId,
    data
) => {

    return await updateDeliveryLifecycle(

        companyId,

        userId,

        tripId,

        deliveryId,

        data,

        "delivered"
    )
}


// ==================== DRIVER RELEASE STATUS ====================

const getDriverReleaseStatus = async (
    companyId,
    driver,
    completedAt,
    session
) => {

    const user = await User.findOne({

        _id: driver.userId,

        companyId,

        role: "driver",

        isActive: true

    })
        .select("_id")
        .session(session)
        .lean()


    const today = new Date(

        completedAt.getTime() +
        330 * 60 * 1000

    ).toISOString().slice(0, 10)


    const expiry = new Date(
        driver.licenseExpiry
    )


    const validLicense =

        Boolean(driver.licenseExpiry) &&

        Number.isFinite(expiry.getTime()) &&

        expiry.toISOString().slice(0, 10) >=
            today &&

        Boolean(driver.licenseCategories?.length)


    return user && validLicense

        ? "available"

        : "unavailable"
}


// ==================== VEHICLE RELEASE STATUS ====================

const getVehicleReleaseStatus = vehicle => {

    const documentSummary =
        getVehicleDocumentSummary(vehicle)


    return (

        vehicle.isActive &&

        documentSummary.isDocumentEligible &&

        Number.isFinite(vehicle.loadCapacityKg) &&

        vehicle.loadCapacityKg > 0

    )

        ? "available"

        : "unavailable"
}


// ==================== COMPLETE TRIP ====================

const completeTripService = async (
    companyId,
    userId,
    tripId,
    data
) => {

    validateObjectId(
        tripId,
        "trip ID"
    )


    validateFields(data, [

        "endOdometerKm",

        "remarks"
    ])


    const endOdometerKm = validateOdometer(

        data.endOdometerKm,

        "endOdometerKm"
    )


    const remarks = validateRemarks(
        data.remarks
    )


    return await runTransaction(async session => {

        // 1. Retrieve authorized trip.

        const trip = await getAuthorizedTrip(

            companyId,

            userId,

            tripId,

            session
        )


        validateTripTransition(

            trip.status,

            "completed"
        )


        // 2. Verify driver and vehicle.

        const {

            driver,

            vehicle

        } = await getOperationalResources(

            companyId,

            trip,

            session
        )


        // 3. Verify all deliveries are completed.

        const deliveryProgress =
            await getDeliveryProgress(

                companyId,

                trip,

                session
            )


        if (
            !deliveryProgress.allDeliveriesCompleted
        ) {

            throw createError(
                "All deliveries must be completed before completing the trip",
                409
            )
        }


        // 4. Validate final odometer.

        if (
            !Number.isFinite(trip.startOdometerKm) ||
            !Number.isFinite(vehicle.odometerKm) ||
            endOdometerKm < trip.startOdometerKm ||
            endOdometerKm < vehicle.odometerKm
        ) {

            throw createError(
                "End odometer cannot be lower than the starting or current vehicle odometer",
                400
            )
        }


        const completedAt = new Date()


        // 5. Verify chronological consistency.

        const completedDeliveries =
            await Delivery.find({

                _id: {
                    $in: trip.deliveryIds
                },

                companyId,

                status: "delivered",

                assignedDriver: trip.driverId,

                assignedVehicle: trip.vehicleId

            })
                .select("pickedUpAt arrivedAt deliveredAt")
                .session(session)
                .lean()


        const invalidTimestamps =
            completedDeliveries.length !==
                trip.deliveryIds.length ||

            completedDeliveries.some(delivery => {

                if (
                    !delivery.pickedUpAt ||
                    !delivery.arrivedAt ||
                    !delivery.deliveredAt
                ) {
                    return true
                }

                const pickup = new Date(
                    delivery.pickedUpAt
                ).getTime()

                const arrival = new Date(
                    delivery.arrivedAt
                ).getTime()

                const delivered = new Date(
                    delivery.deliveredAt
                ).getTime()

                return (

                    ![pickup, arrival, delivered]
                        .every(Number.isFinite) ||

                    pickup <
                        new Date(trip.startedAt).getTime() ||

                    arrival < pickup ||

                    delivered < arrival ||

                    delivered > completedAt.getTime()
                )
            })


        if (
            invalidTimestamps ||

            completedAt.getTime() <
                new Date(trip.startedAt).getTime()
        ) {

            throw createError(
                "Trip or delivery completion timestamps are inconsistent",
                409
            )
        }


        // 6. Determine safe release statuses.

        const driverReleaseStatus =
            await getDriverReleaseStatus(

                companyId,

                driver,

                completedAt,

                session
            )


        const vehicleReleaseStatus =
            getVehicleReleaseStatus(vehicle)


        // 7. Complete trip.

        trip.status = "completed"

        trip.isActive = false

        trip.completedAt = completedAt

        trip.endOdometerKm = endOdometerKm


        trip.statusHistory.push({

            status: "completed",

            changedBy: userId,

            changedAt: completedAt,

            remarks:
                remarks || "Trip completed successfully"
        })


        await trip.save({
            session
        })


        // 8. Release driver.

        const driverResult =
            await Driver.updateOne(

                {
                    _id: trip.driverId,

                    companyId,

                    availabilityStatus: "on_trip"
                },

                {
                    $set: {

                        availabilityStatus:
                            driverReleaseStatus
                    }
                },

                {
                    session,

                    runValidators: true
                }
            )


        if (driverResult.modifiedCount !== 1) {

            throw createError(
                "Driver release failed",
                409
            )
        }


        // 9. Release vehicle and update odometer.

        const vehicleResult =
            await Vehicle.updateOne(

                {
                    _id: trip.vehicleId,

                    companyId,

                    availabilityStatus: "on_trip",

                    odometerKm: {
                        $lte: endOdometerKm
                    }
                },

                {
                    $set: {

                        availabilityStatus:
                            vehicleReleaseStatus,

                        odometerKm: endOdometerKm
                    }
                },

                {
                    session,

                    runValidators: true
                }
            )


        if (vehicleResult.modifiedCount !== 1) {

            throw createError(
                "Vehicle release failed",
                409
            )
        }


        // 10. Calculate final trip metrics.

        const distanceTravelledKm =

            endOdometerKm -
            trip.startOdometerKm


        const actualDurationMinutes = Math.round(

            (
                completedAt.getTime() -

                new Date(trip.startedAt).getTime()

            ) / 60000
        )


        return {

            trip: trip.toObject(),

            completionSummary: {

                ...deliveryProgress,

                distanceTravelledKm,

                actualDurationMinutes,

                driver: {

                    driverId: trip.driverId,

                    availabilityStatus:
                        driverReleaseStatus
                },

                vehicle: {

                    vehicleId: trip.vehicleId,

                    availabilityStatus:
                        vehicleReleaseStatus,

                    odometerKm: endOdometerKm
                }
            }
        }
    })
}


// ==================== EXPORT ====================

module.exports = {

    arriveDeliveryService,

    completeDeliveryService,

    completeTripService
}

