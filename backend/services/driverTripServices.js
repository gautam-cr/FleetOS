
const mongoose = require("mongoose")

const Trip = require("../models/tripModel")
const Driver = require("../models/driverModel")
const Delivery = require("../models/deliveryModel")

const createError = require("../utils/createError")

const {
    buildTripQuery,
    buildTripPagination
} = require("../utils/tripQueryUtils")


// ==================== ALLOWED QUERY FIELDS ====================

const allowedQueryFields = [

    "search",

    "status",

    "isActive",

    "page",

    "limit",

    "sort"
]


// ==================== GET DRIVER PROFILE ====================

const getDriverProfile = async (
    companyId,
    userId
) => {

    const driver = await Driver.findOne({

        companyId,

        userId

    })
        .select("_id availabilityStatus")
        .lean()


    if (!driver) {

        throw createError(
            "Driver profile not found",
            404
        )
    }

    return driver
}


// ==================== VALIDATE DRIVER QUERY ====================

const validateDriverQuery = query => {

    for (const field of Object.keys(query)) {

        if (!allowedQueryFields.includes(field)) {

            throw createError(

                `Unsupported query field: ${field}`,

                400
            )
        }
    }
}


// ==================== POPULATE VEHICLE ====================

const populateVehicle = (
    query,
    companyId
) => {

    return query.populate({

        path: "vehicleId",

        match: {
            companyId
        },

        select:
            "registrationNumber vehicleType manufacturer model loadCapacityKg availabilityStatus odometerKm"
    })
}


// ==================== BUILD TRIP METRICS ====================

const buildTripMetrics = trip => {

    const remainingCapacityKg =

        trip.vehicleCapacityKg -
        trip.totalWeightKg


    const utilizationPercentage =

        trip.vehicleCapacityKg > 0

            ? Number(

                (
                    trip.totalWeightKg /
                    trip.vehicleCapacityKg *
                    100
                ).toFixed(2)
            )

            : 0


    const distanceTravelledKm =

        Number.isFinite(trip.startOdometerKm) &&

        Number.isFinite(trip.endOdometerKm)

            ? trip.endOdometerKm -
              trip.startOdometerKm

            : null


    const terminalAt =

        trip.completedAt ||
        trip.failedAt


    const actualDurationMinutes =

        trip.startedAt && terminalAt

            ? Math.round(

                (
                    new Date(terminalAt).getTime() -

                    new Date(trip.startedAt).getTime()
                ) / 60000
            )

            : null


    return {

        loadSummary: {

            totalDeliveries:
                trip.deliveryIds.length,

            totalWeightKg:
                trip.totalWeightKg,

            vehicleCapacityKg:
                trip.vehicleCapacityKg,

            remainingCapacityKg,

            utilizationPercentage
        },

        tripMetrics: {

            distanceTravelledKm,

            actualDurationMinutes
        }
    }
}


// ==================== FORMAT DRIVER TRIP ====================

const formatDriverTrip = trip => {

    return {

        ...trip,

        ...buildTripMetrics(trip)
    }
}


// ==================== GET ACTIVE DELIVERY DETAILS ====================

const getActiveDeliveryDetails = async (
    companyId,
    trip
) => {

    // Historical trips must not expose delivery
    // addresses after cancellation or reassignment.

    if (!trip.isActive) {

        return []
    }


    const deliveries = await Delivery.find({

        _id: {
            $in: trip.deliveryIds
        },

        companyId,

        assignedDriver: trip.driverId,

        assignedVehicle: trip.vehicleId

    })
        .select(

            "trackingNumber status priority " +

            "pickupAddress deliveryAddress " +

            "packageDetails scheduledPickupAt " +

            "expectedDeliveryAt specialInstructions " +

            "pickedUpAt arrivedAt deliveredAt"
        )
        .lean()


    const deliveryMap = new Map(

        deliveries.map(delivery => [

            String(delivery._id),

            delivery
        ])
    )


    // Preserve the original delivery order.

    return trip.deliveryIds

        .map(id => deliveryMap.get(String(id)))

        .filter(Boolean)
}


// ==================== FORMAT TRIP DETAILS ====================

const formatTripDetails = async (
    companyId,
    trip
) => {

    const deliveries =
        await getActiveDeliveryDetails(

            companyId,

            trip
        )


    const deliveryProgress = trip.isActive

        ? {

            totalDeliveries:
                trip.deliveryIds.length,

            assigned: deliveries.filter(

                delivery =>
                    delivery.status === "assigned"

            ).length,

            inTransit: deliveries.filter(

                delivery =>
                    delivery.status === "in_transit"

            ).length,

            arrived: deliveries.filter(

                delivery =>
                    delivery.status === "arrived"

            ).length,

            delivered: deliveries.filter(

                delivery =>
                    delivery.status === "delivered"

            ).length,

            missingDeliveries:

                trip.deliveryIds.length -
                deliveries.length
        }

        : null


    return {

        ...formatDriverTrip(trip),

        deliveries,

        deliveryProgress
    }
}


// ==================== GET MY TRIPS ====================

const getMyTripsService = async (
    companyId,
    userId,
    query = {}
) => {

    validateDriverQuery(query)


    const driver = await getDriverProfile(

        companyId,

        userId
    )


    const {

        filter,

        sort,

        currentPage,

        limit,

        skip

    } = buildTripQuery(

        companyId,

        query
    )


    // Mandatory driver ownership filter.

    filter.driverId = driver._id


    const tripQuery = Trip.find(filter)

        .select(

            "-__v -statusHistory -createdBy " +

            "-notes -cancellationReason -failureReason"
        )

        .sort(sort)

        .skip(skip)

        .limit(limit)


    const [trips, totalTrips] = await Promise.all([

        populateVehicle(

            tripQuery,

            companyId

        ).lean(),

        Trip.countDocuments(filter)
    ])


    return {

        driverId: driver._id,

        availabilityStatus:
            driver.availabilityStatus,

        trips: trips.map(formatDriverTrip),

        pagination: buildTripPagination(

            currentPage,

            limit,

            totalTrips
        )
    }
}


// ==================== GET MY TRIP BY ID ====================

const getMyTripByIdService = async (
    companyId,
    userId,
    tripId
) => {

    if (
        !mongoose.isObjectIdOrHexString(tripId)
    ) {

        throw createError(
            "Invalid trip ID",
            400
        )
    }


    const driver = await getDriverProfile(

        companyId,

        userId
    )


    const tripQuery = Trip.findOne({

        _id: tripId,

        companyId,

        driverId: driver._id

    }).select(

        "-__v -createdBy -notes " +

        "-cancellationReason -failureReason " +

        "-statusHistory.changedBy " +

        "-statusHistory.remarks"
    )


    const trip = await populateVehicle(

        tripQuery,

        companyId

    ).lean()


    if (!trip) {

        throw createError(
            "Trip not found",
            404
        )
    }


    return await formatTripDetails(

        companyId,

        trip
    )
}


// ==================== GET MY ACTIVE TRIP ====================

const getMyActiveTripService = async (
    companyId,
    userId
) => {

    const driver = await getDriverProfile(

        companyId,

        userId
    )


    const tripQuery = Trip.findOne({

        companyId,

        driverId: driver._id,

        isActive: true,

        status: {

            $in: [
                "assigned",
                "in_progress"
            ]
        }

    }).select(

        "-__v -createdBy -notes " +

        "-cancellationReason -failureReason " +

        "-statusHistory.changedBy " +

        "-statusHistory.remarks"
    )


    const trip = await populateVehicle(

        tripQuery,

        companyId

    ).lean()


    if (!trip) {

        return {

            driverId: driver._id,

            availabilityStatus:
                driver.availabilityStatus,

            hasActiveTrip: false,

            trip: null
        }
    }


    return {

        driverId: driver._id,

        availabilityStatus:
            driver.availabilityStatus,

        hasActiveTrip: true,

        trip: await formatTripDetails(

            companyId,

            trip
        )
    }
}


// ==================== EXPORT ====================

module.exports = {

    getMyTripsService,

    getMyTripByIdService,

    getMyActiveTripService
}
