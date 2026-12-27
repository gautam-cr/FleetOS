
const mongoose = require("mongoose")

const Trip = require("../models/tripModel")

const createError = require("../utils/createError")

const {
    buildTripQuery,
    buildTripPagination
} = require("../utils/tripQueryUtils")


// ==================== POPULATE TRIP DETAILS ====================

const populateTripDetails = (
    query,
    companyId,
    includeHistory = false
) => {

    query.populate({

        path: "driverId",

        match: {
            companyId
        },

        select:
            "userId licenseNumber licenseExpiry licenseCategories availabilityStatus",

        populate: {

            path: "userId",

            match: {
                companyId
            },

            select:
                "name email phone isActive role"
        }
    })


    query.populate({

        path: "vehicleId",

        match: {
            companyId
        },

        select:
            "registrationNumber vehicleType manufacturer model loadCapacityKg availabilityStatus isActive odometerKm"
    })


    query.populate({

        path: "deliveryIds",

        match: {
            companyId
        },

        select: includeHistory

            ? "trackingNumber customerId status priority pickupAddress deliveryAddress packageDetails scheduledPickupAt expectedDeliveryAt pickedUpAt arrivedAt deliveredAt specialInstructions cancellationReason failureReason"

            : "trackingNumber status priority packageDetails scheduledPickupAt expectedDeliveryAt"
    })


    query.populate({

        path: "createdBy",

        match: {
            companyId
        },

        select:
            "name email role"
    })


    if (includeHistory) {

        query.populate({

            path: "statusHistory.changedBy",

            match: {
                companyId
            },

            select:
                "name email role"
        })
    }

    return query
}


// ==================== BUILD LOAD SUMMARY ====================

const buildLoadSummary = trip => {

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


    return {

        totalDeliveries:
            trip.deliveryIds.length,

        totalWeightKg:
            trip.totalWeightKg,

        vehicleCapacityKg:
            trip.vehicleCapacityKg,

        remainingCapacityKg,

        utilizationPercentage
    }
}


// ==================== GET ALL TRIPS ====================

const getAllTripsService = async (
    companyId,
    query = {}
) => {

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


    const tripQuery = Trip.find(filter)

        .select(
            "-__v -statusHistory"
        )

        .sort(sort)

        .skip(skip)

        .limit(limit)


    const [trips, totalTrips] = await Promise.all([

        populateTripDetails(
            tripQuery,
            companyId
        ).lean(),

        Trip.countDocuments(filter)
    ])


    const formattedTrips = trips.map(trip => ({

        ...trip,

        loadSummary: buildLoadSummary(trip)
    }))


    return {

        trips: formattedTrips,

        pagination: buildTripPagination(

            currentPage,

            limit,

            totalTrips
        )
    }
}


// ==================== GET TRIP BY ID ====================

const getTripByIdService = async (
    companyId,
    tripId
) => {

    // Validate trip ID.

    if (
        !mongoose.isObjectIdOrHexString(tripId)
    ) {

        throw createError(
            "Invalid trip ID",
            400
        )
    }


    // Retrieve only the authenticated company's trip.

    const tripQuery = Trip.findOne({

        _id: tripId,

        companyId
    })

        .select("-__v")


    // Populate complete trip information.

    const trip = await populateTripDetails(

        tripQuery,

        companyId,

        true

    ).lean()


    // Prevent cross-company access.

    if (!trip) {

        throw createError(
            "Trip not found",
            404
        )
    }


    // Calculate total packages.

    const totalPackages = trip.deliveryIds.reduce(

        (total, delivery) =>

            total +
            (delivery.packageDetails?.quantity || 0),

        0
    )


    // Calculate actual distance when available.

    const distanceTravelledKm =

        Number.isFinite(trip.startOdometerKm) &&

        Number.isFinite(trip.endOdometerKm)

            ? trip.endOdometerKm -
              trip.startOdometerKm

            : null


    // Calculate actual trip duration when available.

    const terminalAt =
        trip.completedAt || trip.failedAt

    const actualDurationMinutes =

        trip.startedAt && terminalAt

            ? Math.round(

                (
                    new Date(terminalAt).getTime() -

                    new Date(trip.startedAt).getTime()
                ) / 60000
            )

            : null


    // Return complete trip information.

    return {

        ...trip,

        loadSummary: {

            ...buildLoadSummary(trip),

            totalPackages
        },

        tripMetrics: {

            distanceTravelledKm,

            actualDurationMinutes
        }
    }
}


// ==================== EXPORT ====================

module.exports = {

    getAllTripsService,

    getTripByIdService
}
