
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


// ==================== VALIDATE REASON ====================

const validateReason = reason => {

    if (
        typeof reason !== "string" ||
        !reason.trim() ||
        reason.trim().length > 500
    ) {

        throw createError(
            "Reason must contain 1 to 500 characters",
            400
        )
    }

    return reason.trim()
}


// ==================== VERIFY MANAGEMENT ACCOUNT ====================

const verifyManagementAccount = async (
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
                "dispatcher"
            ]
        }

    })
        .select("_id")
        .session(session)
        .lean()


    if (!user) {

        throw createError(
            "Account is inactive or unauthorized",
            403
        )
    }
}


// ==================== GET TRIP ====================

const getTrip = async (
    companyId,
    tripId,
    session
) => {

    const trip = await Trip.findOne({

        _id: tripId,

        companyId

    }).session(session)


    if (!trip) {

        throw createError(
            "Trip not found",
            404
        )
    }

    return trip
}


// ==================== GET RESERVED RESOURCES ====================

const getReservedResources = async (
    companyId,
    trip,
    expectedStatus,
    session
) => {

    const driver = await Driver.findOne({

        _id: trip.driverId,

        companyId,

        availabilityStatus: expectedStatus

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

        availabilityStatus: expectedStatus

    }).session(session).lean()


    if (!vehicle) {

        throw createError(
            "Vehicle reservation is inconsistent",
            409
        )
    }


    return {
        driver,
        vehicle
    }
}


// ==================== GET RESERVED DELIVERIES ====================

const getReservedDeliveries = async (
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

    }).session(session).lean()


    if (
        deliveries.length !==
        trip.deliveryIds.length
    ) {

        throw createError(
            "Delivery reservations are inconsistent",
            409
        )
    }

    return deliveries
}


// ==================== DRIVER RELEASE STATUS ====================

const getDriverReleaseStatus = async (
    companyId,
    driver,
    changedAt,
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

        changedAt.getTime() +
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


// ==================== RETURN DELIVERY TO CREATED ====================

const releaseUncollectedDelivery = async (
    companyId,
    userId,
    trip,
    delivery,
    changedAt,
    session
) => {

    if (
        delivery.status !== "assigned" ||
        delivery.pickedUpAt ||
        delivery.arrivedAt ||
        delivery.deliveredAt ||
        delivery.cancelledAt ||
        delivery.failedAt
    ) {

        throw createError(
            "Delivery cannot be returned to created",
            409
        )
    }


    const result = await Delivery.updateOne(

        {
            _id: delivery._id,

            companyId,

            status: "assigned",

            pickedUpAt: null,

            assignedDriver: trip.driverId,

            assignedVehicle: trip.vehicleId
        },

        {
            $set: {

                status: "created",

                assignedDriver: null,

                assignedVehicle: null
            },

            $push: {

                statusHistory: {

                    status: "created",

                    changedBy: userId,

                    changedAt,

                    remarks:
                        `Released from trip ${trip.tripNumber}`
                }
            }
        },

        {
            session,

            runValidators: true
        }
    )


    if (result.modifiedCount !== 1) {

        throw createError(
            "Delivery release failed",
            409
        )
    }
}


// ==================== MARK COLLECTED DELIVERY FAILED ====================

const failCollectedDelivery = async (
    companyId,
    userId,
    trip,
    delivery,
    reason,
    changedAt,
    session
) => {

    if (
        !["in_transit", "arrived"].includes(
            delivery.status
        ) ||
        !delivery.pickedUpAt ||
        delivery.deliveredAt ||
        delivery.cancelledAt ||
        delivery.failedAt
    ) {

        throw createError(
            "Delivery is not eligible for failure",
            409
        )
    }


    const pickupTime = new Date(
        delivery.pickedUpAt
    ).getTime()


    const startTime = new Date(
        trip.startedAt
    ).getTime()


    if (
        !Number.isFinite(pickupTime) ||
        pickupTime < startTime ||
        pickupTime > changedAt.getTime()
    ) {

        throw createError(
            "Delivery pickup timestamp is inconsistent",
            409
        )
    }


    if (delivery.status === "arrived") {

        const arrivalTime = new Date(
            delivery.arrivedAt
        ).getTime()

        if (
            !delivery.arrivedAt ||
            !Number.isFinite(arrivalTime) ||
            arrivalTime < pickupTime ||
            arrivalTime > changedAt.getTime()
        ) {

            throw createError(
                "Delivery arrival timestamp is inconsistent",
                409
            )
        }
    }


    const result = await Delivery.updateOne(

        {
            _id: delivery._id,

            companyId,

            status: delivery.status,

            assignedDriver: trip.driverId,

            assignedVehicle: trip.vehicleId
        },

        {
            $set: {

                status: "failed",

                failedAt: changedAt,

                failureReason: reason
            },

            $push: {

                statusHistory: {

                    status: "failed",

                    changedBy: userId,

                    changedAt,

                    remarks: reason
                }
            }
        },

        {
            session,

            runValidators: true
        }
    )


    if (result.modifiedCount !== 1) {

        throw createError(
            "Delivery failure update unsuccessful",
            409
        )
    }
}


// ==================== RELEASE DRIVER ====================

const releaseDriver = async (
    companyId,
    trip,
    expectedStatus,
    releaseStatus,
    session
) => {

    const result = await Driver.updateOne(

        {
            _id: trip.driverId,

            companyId,

            availabilityStatus: expectedStatus
        },

        {
            $set: {

                availabilityStatus: releaseStatus
            }
        },

        {
            session,

            runValidators: true
        }
    )


    if (result.modifiedCount !== 1) {

        throw createError(
            "Driver release failed",
            409
        )
    }
}


// ==================== RELEASE VEHICLE ====================

const releaseVehicle = async (
    companyId,
    trip,
    expectedStatus,
    releaseStatus,
    session,
    endOdometerKm = null
) => {

    const filter = {

        _id: trip.vehicleId,

        companyId,

        availabilityStatus: expectedStatus
    }


    const update = {

        availabilityStatus: releaseStatus
    }


    if (endOdometerKm !== null) {

        filter.odometerKm = {

            $lte: endOdometerKm
        }

        update.odometerKm = endOdometerKm
    }


    const result = await Vehicle.updateOne(

        filter,

        {
            $set: update
        },

        {
            session,

            runValidators: true
        }
    )


    if (result.modifiedCount !== 1) {

        throw createError(
            "Vehicle release failed",
            409
        )
    }
}


// ==================== CANCEL TRIP ====================

const cancelTripService = async (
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

        "reason",

        "remarks"
    ])


    const reason = validateReason(
        data.reason
    )

    const remarks = validateRemarks(
        data.remarks
    )


    return await runTransaction(async session => {

        // 1. Verify account.

        await verifyManagementAccount(

            companyId,

            userId,

            session
        )


        // 2. Retrieve trip.

        const trip = await getTrip(

            companyId,

            tripId,

            session
        )


        validateTripTransition(

            trip.status,

            "cancelled"
        )


        if (
            !trip.isActive ||
            trip.startedAt
        ) {

            throw createError(
                "Only an assigned trip that has not started can be cancelled",
                409
            )
        }


        // 3. Verify resources.

        const {

            driver,

            vehicle

        } = await getReservedResources(

            companyId,

            trip,

            "assigned",

            session
        )


        const deliveries =
            await getReservedDeliveries(

                companyId,

                trip,

                session
            )


        const cancelledAt = new Date()


        // 4. Determine release statuses.

        const driverReleaseStatus =
            await getDriverReleaseStatus(

                companyId,

                driver,

                cancelledAt,

                session
            )


        const vehicleReleaseStatus =
            getVehicleReleaseStatus(vehicle)


        // 5. Cancel trip.

        trip.status = "cancelled"

        trip.isActive = false

        trip.cancelledAt = cancelledAt

        trip.cancellationReason = reason


        trip.statusHistory.push({

            status: "cancelled",

            changedBy: userId,

            changedAt: cancelledAt,

            remarks: remarks || reason
        })


        await trip.save({
            session
        })


        // 6. Release deliveries.

        for (const delivery of deliveries) {

            await releaseUncollectedDelivery(

                companyId,

                userId,

                trip,

                delivery,

                cancelledAt,

                session
            )
        }


        // 7. Release driver.

        await releaseDriver(

            companyId,

            trip,

            "assigned",

            driverReleaseStatus,

            session
        )


        // 8. Release vehicle.

        await releaseVehicle(

            companyId,

            trip,

            "assigned",

            vehicleReleaseStatus,

            session
        )


        return {

            trip: trip.toObject(),

            cancellationSummary: {

                reason,

                releasedDeliveries:
                    deliveries.length,

                deliveries: deliveries.map(
                    delivery => ({

                        deliveryId: delivery._id,

                        trackingNumber:
                            delivery.trackingNumber,

                        status: "created"
                    })
                ),

                driver: {

                    driverId: trip.driverId,

                    availabilityStatus:
                        driverReleaseStatus
                },

                vehicle: {

                    vehicleId: trip.vehicleId,

                    availabilityStatus:
                        vehicleReleaseStatus,

                    odometerKm: vehicle.odometerKm
                }
            }
        }
    })
}


// ==================== FAIL TRIP ====================

const failTripService = async (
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

        "reason",

        "remarks",

        "endOdometerKm"
    ])


    const reason = validateReason(
        data.reason
    )


    const remarks = validateRemarks(
        data.remarks
    )


    const endOdometerKm =

        data.endOdometerKm === undefined

            ? null

            : validateOdometer(

                data.endOdometerKm,

                "endOdometerKm"
            )


    return await runTransaction(async session => {

        // 1. Verify management account.

        await verifyManagementAccount(

            companyId,

            userId,

            session
        )


        // 2. Retrieve trip.

        const trip = await getTrip(

            companyId,

            tripId,

            session
        )


        validateTripTransition(

            trip.status,

            "failed"
        )


        if (
            !trip.isActive ||
            !trip.startedAt
        ) {

            throw createError(
                "Only an active trip in progress can be failed",
                409
            )
        }


        // 3. Verify resources.

        const {

            vehicle

        } = await getReservedResources(

            companyId,

            trip,

            "on_trip",

            session
        )


        const deliveries =
            await getReservedDeliveries(

                companyId,

                trip,

                session
            )


        // 4. Validate final odometer if provided.

        if (
            endOdometerKm !== null && (

                !Number.isFinite(
                    trip.startOdometerKm
                ) ||

                !Number.isFinite(
                    vehicle.odometerKm
                ) ||

                endOdometerKm <
                    trip.startOdometerKm ||

                endOdometerKm <
                    vehicle.odometerKm
            )
        ) {

            throw createError(
                "End odometer cannot be lower than the starting or current vehicle odometer",
                400
            )
        }


        const failedAt = new Date()


        if (
            failedAt.getTime() <
                new Date(trip.startedAt).getTime()
        ) {

            throw createError(
                "Trip failure timestamp is inconsistent",
                409
            )
        }


        // 5. Mark trip failed.

        trip.status = "failed"

        trip.isActive = false

        trip.failedAt = failedAt

        trip.failureReason = reason

        trip.endOdometerKm = endOdometerKm


        trip.statusHistory.push({

            status: "failed",

            changedBy: userId,

            changedAt: failedAt,

            remarks: remarks || reason
        })


        await trip.save({
            session
        })


        // 6. Process deliveries.

        let releasedDeliveries = 0

        let failedDeliveries = 0

        let deliveredDeliveries = 0


        const deliveryResults = []


        for (const delivery of deliveries) {

            let finalStatus


            if (delivery.status === "assigned") {

                await releaseUncollectedDelivery(

                    companyId,

                    userId,

                    trip,

                    delivery,

                    failedAt,

                    session
                )

                releasedDeliveries++

                finalStatus = "created"

            } else if (

                ["in_transit", "arrived"].includes(
                    delivery.status
                )

            ) {

                await failCollectedDelivery(

                    companyId,

                    userId,

                    trip,

                    delivery,

                    reason,

                    failedAt,

                    session
                )

                failedDeliveries++

                finalStatus = "failed"

            } else if (
                delivery.status === "delivered"
            ) {

                deliveredDeliveries++

                finalStatus = "delivered"

            } else {

                throw createError(
                    "Unexpected delivery status in active trip",
                    409
                )
            }


            deliveryResults.push({

                deliveryId: delivery._id,

                trackingNumber:
                    delivery.trackingNumber,

                status: finalStatus
            })
        }


        // 7. Release driver for manual review.

        await releaseDriver(

            companyId,

            trip,

            "on_trip",

            "unavailable",

            session
        )


        // 8. Release vehicle for manual review.

        await releaseVehicle(

            companyId,

            trip,

            "on_trip",

            "unavailable",

            session,

            endOdometerKm
        )


        return {

            trip: trip.toObject(),

            failureSummary: {

                reason,

                releasedDeliveries,

                failedDeliveries,

                deliveredDeliveries,

                deliveries: deliveryResults,

                distanceTravelledKm:

                    endOdometerKm !== null

                        ? endOdometerKm -
                          trip.startOdometerKm

                        : null,

                driver: {

                    driverId: trip.driverId,

                    availabilityStatus:
                        "unavailable"
                },

                vehicle: {

                    vehicleId: trip.vehicleId,

                    availabilityStatus:
                        "unavailable",

                    odometerKm:
                        endOdometerKm ??
                        vehicle.odometerKm
                },

                requiresManualReview: true
            }
        }
    })
}


// ==================== EXPORT ====================

module.exports = {

    cancelTripService,

    failTripService
}
