
const mongoose = require("mongoose")

const GPSLocation = require("../models/gpsLocationModel")
const Driver = require("../models/driverModel")
const Trip = require("../models/tripModel")
const Delivery = require("../models/deliveryModel")

const createError = require("../utils/createError")

const trackingStatuses = [
    "in_transit",
    "arrived"
]


// ==================== FORMAT PRIVATE LOCATION ====================

const formatPrivateLocation = location => {

    if (!location) return null

    const [longitude, latitude] =
        location.location.coordinates

    return {
        gpsLocationId: String(location._id),
        latitude,
        longitude,
        recordedAt: location.recordedAt
    }
}


// ==================== FORMAT DRIVER LOCATION ====================

const formatDriverLocation = location => {

    if (!location) return null

    return {
        ...formatPrivateLocation(location),
        tripId: String(location.tripId),
        vehicleId: String(location.vehicleId),
        speedKmph: location.speedKmph,
        heading: location.heading,
        accuracyMeters: location.accuracyMeters
    }
}


// ==================== GET TRIP LOCATION ====================

const getTripLocation = async (
    companyId,
    trip,
    minimumRecordedAt
) => {

    const filter = {
        companyId,
        tripId: trip._id,
        driverId: trip.driverId,
        vehicleId: trip.vehicleId
    }

    if (minimumRecordedAt) {

        filter.recordedAt = {
            $gte: minimumRecordedAt
        }
    }

    return GPSLocation.findOne(filter)
        .sort({
            recordedAt: -1,
            _id: -1
        })
        .lean()
}


// ==================== DRIVER LIVE TRACKING ====================

const getDriverTripLocationService = async (
    companyId,
    userId
) => {

    const driver = await Driver.findOne({
        companyId,
        userId
    }).lean()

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
    }).lean()

    if (!trip) {

        return {
            hasActiveTrip: false,
            hasLocation: false,
            tripId: null,
            latestLocation: null
        }
    }

    const location = await getTripLocation(
        companyId,
        trip,
        trip.startedAt
    )

    return {
        hasActiveTrip: true,
        hasLocation: Boolean(location),
        tripId: String(trip._id),
        tripNumber: trip.tripNumber,
        latestLocation: formatDriverLocation(location)
    }
}


// ==================== CUSTOMER LIVE TRACKING ====================

const getCustomerDeliveryLocationService = async (
    companyId,
    userId,
    deliveryId
) => {

    if (!mongoose.isObjectIdOrHexString(deliveryId)) {

        throw createError(
            "Invalid delivery ID",
            400
        )
    }

    const delivery = await Delivery.findOne({
        _id: deliveryId,
        companyId,
        customerId: userId
    }).lean()

    if (!delivery) {

        throw createError(
            "Delivery not found",
            404
        )
    }

    const response = {
        deliveryId: String(delivery._id),
        trackingNumber: delivery.trackingNumber,
        deliveryStatus: delivery.status,
        trackingAvailable: false,
        hasLocation: false,
        latestLocation: null
    }

    if (
        !trackingStatuses.includes(delivery.status) ||
        !delivery.pickedUpAt ||
        !delivery.assignedDriver ||
        !delivery.assignedVehicle
    ) {

        return response
    }

    const trip = await Trip.findOne({
        companyId,
        deliveryIds: delivery._id,
        driverId: delivery.assignedDriver,
        vehicleId: delivery.assignedVehicle,
        status: "in_progress",
        isActive: true
    }).lean()

    if (!trip) return response

    const location = await getTripLocation(
        companyId,
        trip,
        delivery.pickedUpAt
    )

    return {
        ...response,
        trackingAvailable: true,
        hasLocation: Boolean(location),
        latestLocation: formatPrivateLocation(location)
    }
}


// ==================== PRIVATE BROADCAST RECIPIENTS ====================

const getPrivateTrackingRecipients = async gpsLocation => {

    const companyId = gpsLocation.companyId

    const trip = await Trip.findOne({
        _id: gpsLocation.tripId,
        companyId,
        driverId: gpsLocation.driverId,
        vehicleId: gpsLocation.vehicleId,
        status: "in_progress",
        isActive: true
    }).lean()

    if (
        !trip ||
        !trip.startedAt ||
        new Date(gpsLocation.recordedAt) <
        new Date(trip.startedAt)
    ) {

        return []
    }

    const recipients = []

    const driver = await Driver.findOne({
        _id: trip.driverId,
        companyId,
        availabilityStatus: "on_trip"
    }).lean()

    if (driver) {

        recipients.push({
            userId: String(driver.userId),
            role: "driver",
            event: "gps:trip-location",
            payload: formatDriverLocation(gpsLocation)
        })
    }

    const deliveries = await Delivery.find({
        _id: {
            $in: trip.deliveryIds
        },
        companyId,
        assignedDriver: trip.driverId,
        assignedVehicle: trip.vehicleId,
        status: {
            $in: trackingStatuses
        },
        pickedUpAt: {
            $ne: null,
            $lte: gpsLocation.recordedAt
        }
    }).select(
        "_id customerId trackingNumber status"
    ).lean()

    for (const delivery of deliveries) {

        recipients.push({
            userId: String(delivery.customerId),
            role: "customer",
            event: "gps:delivery-location",
            payload: {
                deliveryId: String(delivery._id),
                trackingNumber: delivery.trackingNumber,
                deliveryStatus: delivery.status,
                ...formatPrivateLocation(gpsLocation)
            }
        })
    }

    return recipients
}


// ==================== EXPORT ====================

module.exports = {
    getDriverTripLocationService,
    getCustomerDeliveryLocationService,
    getPrivateTrackingRecipients
}
