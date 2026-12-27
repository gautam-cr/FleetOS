
const mongoose = require("mongoose")

const GPSLocation = require("../models/gpsLocationModel")
const Driver = require("../models/driverModel")
const Vehicle = require("../models/vehicleModel")
const Trip = require("../models/tripModel")
const User = require("../models/userModel")
const Company = require("../models/companyModel")

const createError = require("../utils/createError")

const {
    validateGPSLocation
} = require("../utils/gpsValidationUtils")


// ==================== TRANSACTION HELPER ====================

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
                "GPS write outcome uncertain. Retry the same location.",
                503
            )
        }

        throw error

    } finally {

        await session.endSession()
    }
}


// ==================== VERIFY ACCOUNT ====================

const verifyTrackingAccount = async (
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
        role: "driver",
        isActive: true
    }).session(session).lean()

    if (!user) {
        throw createError(
            "Driver account is inactive or unauthorized",
            403
        )
    }
}


// ==================== VERIFY ACTIVE TRIP ====================

const getTrackingResources = async (
    companyId,
    userId,
    session
) => {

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

    const trip = await Trip.findOne({
        companyId,
        driverId: driver._id,
        status: "in_progress",
        isActive: true
    }).session(session).lean()

    if (!trip || !trip.startedAt) {

        throw createError(
            "No ongoing trip found for this driver",
            409
        )
    }

    if (driver.availabilityStatus !== "on_trip") {

        throw createError(
            "Driver is not currently on a trip",
            409
        )
    }

    const vehicle = await Vehicle.findOne({
        _id: trip.vehicleId,
        companyId,
        isActive: true,
        availabilityStatus: "on_trip"
    }).session(session).lean()

    if (!vehicle) {

        throw createError(
            "Trip vehicle is unavailable for tracking",
            409
        )
    }

    if (
        vehicle.assignedDriver &&
        String(vehicle.assignedDriver) !==
        String(driver._id)
    ) {
        throw createError(
            "Vehicle driver assignment mismatch",
            409
        )
    }

    return {
        driver,
        trip,
        vehicle
    }
}


// ==================== COMPARE DUPLICATE PAYLOAD ====================

const isSameLocation = (
    existing,
    incoming
) => {

    return (

        existing.location.coordinates[0] ===
        incoming.location.coordinates[0] &&

        existing.location.coordinates[1] ===
        incoming.location.coordinates[1] &&

        existing.speedKmph === incoming.speedKmph &&

        existing.heading === incoming.heading &&

        existing.accuracyMeters ===
        incoming.accuracyMeters &&

        existing.altitudeMeters ===
        incoming.altitudeMeters
    )
}


// ==================== RECORD GPS LOCATION ====================

const recordGPSLocationService = async (
    companyId,
    userId,
    data
) => {

    const receivedAt = new Date()

    const validated = validateGPSLocation(
        data,
        receivedAt
    )

    return await runTransaction(async session => {

        await verifyTrackingAccount(
            companyId,
            userId,
            session
        )

        const {
            driver,
            trip,
            vehicle
        } = await getTrackingResources(
            companyId,
            userId,
            session
        )

        if (
            validated.recordedAt.getTime() <
            new Date(trip.startedAt).getTime()
        ) {

            throw createError(
                "GPS location was recorded before the trip started",
                400
            )
        }

        const duplicateFilter = {
            companyId,
            tripId: trip._id,
            recordedAt: validated.recordedAt
        }

        const existing = await GPSLocation.findOne(
            duplicateFilter
        ).session(session).lean()

        if (existing) {

            if (!isSameLocation(existing, validated)) {

                throw createError(
                    "A different GPS location already exists for this timestamp",
                    409
                )
            }

            return {
                duplicate: true,
                gpsLocation: existing
            }
        }


        // Coordinate GPS writes with trip lifecycle updates.

        const tripLock = await Trip.updateOne({

            _id: trip._id,
            companyId,
            driverId: driver._id,
            status: "in_progress",
            isActive: true,
            __v: trip.__v

        }, {

            $inc: {
                __v: 1
            }

        }, {

            session,
            timestamps: false
        })

        if (tripLock.modifiedCount !== 1) {

            throw createError(
                "Trip state changed. Retry the GPS request.",
                409
            )
        }


        // Store the validated GPS location.

        const gpsLocation = new GPSLocation({

            companyId,

            driverId: driver._id,

            vehicleId: vehicle._id,

            tripId: trip._id,

            ...validated
        })

        await gpsLocation.save({ session })

        return {

            duplicate: false,

            gpsLocation: gpsLocation.toObject()
        }
    })
}


module.exports = {
    recordGPSLocationService
}
