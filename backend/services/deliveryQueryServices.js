
const Delivery = require("../models/deliveryModel")
const User = require("../models/userModel")
const Driver = require("../models/driverModel")
const Vehicle = require("../models/vehicleModel")

const {
    buildDeliveryQuery,
    buildPagination
} = require("../utils/deliveryQueryUtils")


// ==================== GET ALL COMPANY DELIVERIES ====================

const getAllDeliveriesService = async (
    companyId,
    query = {}
) => {

    const {

        filter,

        sort,

        currentPage,

        limit,

        skip

    } = buildDeliveryQuery(
        companyId,
        query
    )

    const [
        deliveries,
        totalDeliveries
    ] = await Promise.all([

        Delivery.find(filter)

            // Return listing information without
            // the complete status history.

            .select(
                "_id companyId trackingNumber customerId " +
                "pickupAddress deliveryAddress packageDetails " +
                "scheduledPickupAt expectedDeliveryAt " +
                "assignedDriver assignedVehicle status priority " +
                "specialInstructions createdBy createdAt updatedAt"
            )

            .populate({

                path: "customerId",

                model: User,

                match: {
                    companyId: companyId
                },

                select: "_id name email phone isActive"
            })

            .populate({

                path: "createdBy",

                model: User,

                match: {
                    companyId: companyId
                },

                select: "_id name role"
            })

            .populate({

                path: "assignedDriver",

                model: Driver,

                match: {
                    companyId: companyId
                },

                select: "_id userId availabilityStatus",

                populate: {

                    path: "userId",

                    model: User,

                    match: {
                        companyId: companyId,
                        role: "driver"
                    },

                    select: "_id name phone isActive"
                }
            })

            .populate({

                path: "assignedVehicle",

                model: Vehicle,

                match: {
                    companyId: companyId
                },

                select:
                    "_id registrationNumber vehicleType " +
                    "manufacturer model availabilityStatus isActive"
            })

            .sort(sort)

            .skip(skip)

            .limit(limit)

            .lean(),

        Delivery.countDocuments(filter)
    ])

    return {

        deliveries,

        pagination: buildPagination(

            currentPage,

            limit,

            totalDeliveries
        )
    }
}


// ==================== EXPORT ====================

module.exports = {
    getAllDeliveriesService
}
