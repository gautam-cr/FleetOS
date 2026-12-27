
const Driver = require("../models/driverModel")

const Vehicle = require("../models/vehicleModel")

const Delivery = require("../models/deliveryModel")

const User = require("../models/userModel")

const Trip = require("../models/tripModel")

const createError = require("../utils/createError")

const {
    validateDispatchRequest
} = require("../utils/dispatchValidationUtils")

const {
    getVehicleDocumentSummary
} = require("../utils/vehicleDocumentUtils")


// ==================== DATE HELPERS ====================

const getISTDate = (value) => {

    return new Date(

        new Date(value).getTime() +
        330 * 60 * 1000

    ).toISOString().slice(0, 10)
}

const isValidThroughTripEnd = (
    expiryDate,
    expectedEndAt
) => {

    if (!expiryDate) {

        return false
    }

    const expiry = new Date(expiryDate)

    if (Number.isNaN(expiry.getTime())) {

        return false
    }

    return expiry.toISOString().slice(0, 10) >=
        getISTDate(expectedEndAt)
}


// ==================== SESSION HELPER ====================

const applySession = (query, session) => {

    if (session) {

        return query.session(session)
    }

    return query
}


// ==================== VALIDATE DRIVER ====================

const validateDriverEligibility = async (

    companyId,

    driverId,

    expectedEndAt,

    session = null

) => {

    const driver = await applySession(

        Driver.findOne({

            _id: driverId,

            companyId: companyId

        }),

        session

    ).lean()


    if (!driver) {

        throw createError(
            "Driver not found",
            404
        )
    }


    const user = await applySession(

        User.findOne({

            _id: driver.userId,

            companyId: companyId,

            role: "driver"

        }).select("_id name isActive role"),

        session

    ).lean()


    if (!user) {

        throw createError(
            "Driver user account not found",
            404
        )
    }


    if (!user.isActive) {

        throw createError(
            "Driver account is deactivated",
            403
        )
    }


    if (driver.availabilityStatus !== "available") {

        throw createError(
            "Driver is not available",
            409
        )
    }


    if (
        !isValidThroughTripEnd(
            driver.licenseExpiry,
            expectedEndAt
        )
    ) {

        throw createError(
            "Driver license must remain valid through the trip end date",
            409
        )
    }


    if (
        !Array.isArray(driver.licenseCategories) ||
        driver.licenseCategories.length === 0
    ) {

        throw createError(
            "Driver license categories are missing",
            409
        )
    }


    const activeTrip = await applySession(

        Trip.exists({

            companyId: companyId,

            driverId: driverId,

            isActive: true

        }),

        session
    )


    if (activeTrip) {

        throw createError(
            "Driver already has an active trip",
            409
        )
    }


    return {

        driver,

        user
    }
}


// ==================== VALIDATE VEHICLE ====================

const validateVehicleEligibility = async (

    companyId,

    vehicleId,

    expectedEndAt,

    session = null

) => {

    const vehicle = await applySession(

        Vehicle.findOne({

            _id: vehicleId,

            companyId: companyId

        }),

        session

    ).lean()


    if (!vehicle) {

        throw createError(
            "Vehicle not found",
            404
        )
    }


    if (!vehicle.isActive) {

        throw createError(
            "Vehicle is inactive",
            403
        )
    }


    if (vehicle.availabilityStatus !== "available") {

        throw createError(
            "Vehicle is not available",
            409
        )
    }


    if (
        !Number.isFinite(vehicle.loadCapacityKg) ||
        vehicle.loadCapacityKg <= 0
    ) {

        throw createError(
            "Vehicle has invalid load capacity",
            409
        )
    }


    const documentSummary =
        getVehicleDocumentSummary(vehicle)


    if (!documentSummary.isDocumentEligible) {

        throw createError(
            "Vehicle has missing or expired required documents",
            409
        )
    }


    // Documents must remain valid until
    // the scheduled end date of the trip.

    for (
        const documentType of
        documentSummary.requiredDocuments
    ) {

        const document =
            vehicle.documents?.[documentType]

        if (
            !isValidThroughTripEnd(
                document?.expiryDate,
                expectedEndAt
            )
        ) {

            throw createError(

                `${documentType} must remain valid through the trip end date`,

                409
            )
        }
    }


    const activeTrip = await applySession(

        Trip.exists({

            companyId: companyId,

            vehicleId: vehicleId,

            isActive: true

        }),

        session
    )


    if (activeTrip) {

        throw createError(
            "Vehicle already has an active trip",
            409
        )
    }


    return vehicle
}


// ==================== VALIDATE DRIVER VEHICLE PAIRING ====================

const validateDriverVehiclePairing = async (

    companyId,

    driver,

    vehicle,

    session = null

) => {

    // Reject a vehicle paired with another driver.

    if (
        vehicle.assignedDriver &&
        vehicle.assignedDriver.toString() !==
        driver._id.toString()
    ) {

        throw createError(
            "Vehicle is paired with another driver",
            409
        )
    }


    // Reject a driver paired with another vehicle.

    const otherVehicle = await applySession(

        Vehicle.exists({

            companyId: companyId,

            assignedDriver: driver._id,

            _id: {
                $ne: vehicle._id
            }

        }),

        session
    )


    if (otherVehicle) {

        throw createError(
            "Driver is paired with another vehicle",
            409
        )
    }
}


// ==================== VALIDATE DELIVERIES ====================

const validateDeliveryEligibility = async (

    companyId,

    deliveryIds,

    scheduledStartAt,

    expectedEndAt,

    session = null

) => {

    const deliveries = await applySession(

        Delivery.find({

            companyId: companyId,

            _id: {
                $in: deliveryIds
            }

        }),

        session

    ).lean()


    if (deliveries.length !== deliveryIds.length) {

        throw createError(
            "One or more deliveries were not found",
            404
        )
    }


    let totalWeightKg = 0

    let totalPackages = 0


    for (const delivery of deliveries) {


        // Only created deliveries are eligible.

        if (delivery.status !== "created") {

            throw createError(

                `Delivery ${delivery.trackingNumber} is not eligible for dispatch. Current status: ${delivery.status}`,

                409
            )
        }


        // Delivery must not have reserved resources.

        if (
            delivery.assignedDriver ||
            delivery.assignedVehicle
        ) {

            throw createError(

                `Delivery ${delivery.trackingNumber} already has assigned resources`,

                409
            )
        }


        // Validate scheduled pickup.

        const pickupTime = new Date(
            delivery.scheduledPickupAt
        ).getTime()

        const deliveryDeadline = new Date(
            delivery.expectedDeliveryAt
        ).getTime()


        if (
            !Number.isFinite(pickupTime) ||
            !Number.isFinite(deliveryDeadline) ||
            deliveryDeadline <= pickupTime
        ) {

            throw createError(

                `Delivery ${delivery.trackingNumber} has an invalid schedule`,

                409
            )
        }


        if (
            pickupTime < scheduledStartAt.getTime() ||
            pickupTime >= expectedEndAt.getTime()
        ) {

            throw createError(

                `Delivery ${delivery.trackingNumber} pickup must fall within the trip schedule`,

                409
            )
        }


        if (
            expectedEndAt.getTime() >
            deliveryDeadline
        ) {

            throw createError(

                `Trip end exceeds the delivery deadline for ${delivery.trackingNumber}`,

                409
            )
        }


        // Calculate shipment weight from database.

        const weight =
            delivery.packageDetails?.weightKg

        const quantity =
            delivery.packageDetails?.quantity


        if (
            !Number.isFinite(weight) ||
            weight <= 0
        ) {

            throw createError(

                `Delivery ${delivery.trackingNumber} has invalid package weight`,

                409
            )
        }


        if (
            !Number.isSafeInteger(quantity) ||
            quantity <= 0
        ) {

            throw createError(

                `Delivery ${delivery.trackingNumber} has invalid package quantity`,

                409
            )
        }


        totalWeightKg += weight

        totalPackages += quantity
    }


    if (
        !Number.isFinite(totalWeightKg) ||
        !Number.isSafeInteger(totalPackages)
    ) {

        throw createError(
            "Invalid combined shipment totals",
            409
        )
    }


    // Verify all linked customer accounts.

    const customerIds = [

        ...new Set(

            deliveries.map(delivery =>
                delivery.customerId.toString()
            )
        )
    ]


    const activeCustomerCount = await applySession(

        User.countDocuments({

            _id: {
                $in: customerIds
            },

            companyId: companyId,

            role: "customer",

            isActive: true

        }),

        session
    )


    if (
        activeCustomerCount !== customerIds.length
    ) {

        throw createError(
            "One or more delivery customers are inactive or invalid",
            409
        )
    }


    // Verify deliveries have no active trip.

    const activeTrip = await applySession(

        Trip.exists({

            companyId: companyId,

            deliveryIds: {
                $in: deliveryIds
            },

            isActive: true

        }),

        session
    )


    if (activeTrip) {

        throw createError(
            "One or more deliveries already belong to an active trip",
            409
        )
    }


    // Preserve requested delivery order.

    const deliveryMap = new Map(

        deliveries.map(delivery => [

            delivery._id.toString(),

            delivery
        ])
    )


    const orderedDeliveries = deliveryIds.map(
        id => deliveryMap.get(id)
    )


    return {

        deliveries: orderedDeliveries,

        totalWeightKg,

        totalPackages
    }
}


// ==================== MAIN DISPATCH ELIGIBILITY SERVICE ====================

const validateDispatchService = async (

    companyId,

    data,

    session = null

) => {

    const validatedData =
        validateDispatchRequest(data)


    const {

        driverId,

        vehicleId,

        deliveryIds,

        scheduledStartAt,

        expectedEndAt,

        notes

    } = validatedData


    // 1. Validate driver.

    const {

        driver,

        user

    } = await validateDriverEligibility(

        companyId,

        driverId,

        expectedEndAt,

        session
    )


    // 2. Validate vehicle.

    const vehicle =
        await validateVehicleEligibility(

            companyId,

            vehicleId,

            expectedEndAt,

            session
        )


    // 3. Validate driver-vehicle pairing.

    await validateDriverVehiclePairing(

        companyId,

        driver,

        vehicle,

        session
    )


    // 4. Validate deliveries.

    const {

        deliveries,

        totalWeightKg,

        totalPackages

    } = await validateDeliveryEligibility(

        companyId,

        deliveryIds,

        scheduledStartAt,

        expectedEndAt,

        session
    )


    // 5. Validate combined vehicle load.

    if (
        totalWeightKg > vehicle.loadCapacityKg
    ) {

        throw createError(

            `Total shipment weight (${totalWeightKg} kg) exceeds vehicle capacity (${vehicle.loadCapacityKg} kg)`,

            409
        )
    }


    const remainingCapacityKg =

        vehicle.loadCapacityKg -
        totalWeightKg


    const utilizationPercentage = Number(

        (
            totalWeightKg /
            vehicle.loadCapacityKg *
            100
        ).toFixed(2)
    )


    // 6. Return eligibility summary.

    return {

        eligible: true,

        driver: {

            driverId: driver._id,

            userId: user._id,

            name: user.name,

            availabilityStatus:
                driver.availabilityStatus,

            licenseExpiry:
                driver.licenseExpiry,

            licenseCategories:
                driver.licenseCategories
        },

        vehicle: {

            vehicleId: vehicle._id,

            registrationNumber:
                vehicle.registrationNumber,

            vehicleType:
                vehicle.vehicleType,

            manufacturer:
                vehicle.manufacturer,

            model:
                vehicle.model,

            availabilityStatus:
                vehicle.availabilityStatus,

            loadCapacityKg:
                vehicle.loadCapacityKg
        },

        deliveries: deliveries.map(delivery => ({

            deliveryId: delivery._id,

            trackingNumber:
                delivery.trackingNumber,

            status:
                delivery.status,

            priority:
                delivery.priority,

            weightKg:
                delivery.packageDetails.weightKg,

            quantity:
                delivery.packageDetails.quantity,

            scheduledPickupAt:
                delivery.scheduledPickupAt,

            expectedDeliveryAt:
                delivery.expectedDeliveryAt
        })),

        loadSummary: {

            totalDeliveries:
                deliveries.length,

            totalPackages,

            totalWeightKg,

            vehicleCapacityKg:
                vehicle.loadCapacityKg,

            remainingCapacityKg,

            utilizationPercentage
        },

        schedule: {

            scheduledStartAt,

            expectedEndAt
        },

        notes,

        validatedAt: new Date()
    }
}


// ==================== EXPORTS ====================

module.exports = {

    validateDriverEligibility,

    validateVehicleEligibility,

    validateDriverVehiclePairing,

    validateDeliveryEligibility,

    validateDispatchService
}
