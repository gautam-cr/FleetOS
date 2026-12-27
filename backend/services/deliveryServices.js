
const Delivery = require("../models/deliveryModel")
const User = require("../models/userModel")
const Driver = require("../models/driverModel")
const Vehicle = require("../models/vehicleModel")
const createError = require("../utils/createError")

const generateTrackingNumber = require(
    "../utils/generateTrackingNumber"
)

const {
    validateCreateDelivery,
    validateObjectId,
    validateFields,
    validateString,
    validateAddress,
    validatePackageDetails,
    validateSchedule,
    validatePriority
} = require("../utils/deliveryValidationUtils")

const {
    validateStatusTransition,
    validateStatusUpdate,
    buildStatusUpdate
} = require("../utils/deliveryLifecycleUtils")


// ==================== CONSTANTS ====================

const editableDeliveryFields = [
    "customerId",
    "pickupAddress",
    "deliveryAddress",
    "packageDetails",
    "scheduledPickupAt",
    "expectedDeliveryAt",
    "priority",
    "specialInstructions"
]

const addressFields = [
    "contactName",
    "contactPhone",
    "addressLine",
    "city",
    "state",
    "postalCode",
    "country",
    "location"
]

const packageFields = [
    "description",
    "weightKg",
    "quantity",
    "isFragile"
]


// ==================== CUSTOMER VERIFICATION ====================

const verifyCustomer = async (companyId, customerId) => {

    const customer = await User.findOne({
        _id: customerId,
        companyId: companyId,
        role: "customer"
    })
        .select("_id name email phone isActive")
        .lean()

    if (!customer) {

        throw createError("Customer not found", 404)
    }

    if (!customer.isActive) {

        throw createError(
            "Customer account is deactivated",
            403
        )
    }

    return customer
}


// ==================== CREATE DELIVERY ====================

const createDeliveryService = async (
    companyId,
    userId,
    data
) => {

    const validatedData = validateCreateDelivery(data)

    const customer = await verifyCustomer(
        companyId,
        validatedData.customerId
    )

    const maxAttempts = 5

    for (
        let attempt = 1;
        attempt <= maxAttempts;
        attempt++
    ) {

        const trackingNumber = generateTrackingNumber()

        try {

            const delivery = await Delivery.create({

                ...validatedData,

                companyId: companyId,

                customerId: customer._id,

                trackingNumber: trackingNumber,

                assignedDriver: null,

                assignedVehicle: null,

                status: "created",

                statusHistory: [
                    {
                        status: "created",
                        changedBy: userId,
                        changedAt: new Date(),
                        remarks: "Delivery order created"
                    }
                ],

                createdBy: userId
            })

            return delivery

        } catch (error) {

            const isTrackingNumberCollision =

                error.code === 11000 &&

                (
                    error.keyPattern?.trackingNumber === 1 ||

                    Object.prototype.hasOwnProperty.call(
                        error.keyValue || {},
                        "trackingNumber"
                    )
                )

            if (!isTrackingNumberCollision) {

                throw error
            }

            if (attempt === maxAttempts) {

                throw createError(
                    "Unable to generate a unique tracking number. Please try again",
                    503
                )
            }
        }
    }
}


// ==================== GET ALL COMPANY DELIVERIES ====================

const getAllDeliveriesService = async (companyId) => {

    const deliveries = await Delivery.find({
        companyId: companyId
    })

        .populate({
            path: "customerId",
            match: {
                companyId: companyId
            },
            select: "_id name email phone isActive"
        })

        .populate({
            path: "createdBy",
            match: {
                companyId: companyId
            },
            select: "_id name role"
        })

        .sort({
            createdAt: -1,
            _id: -1
        })

        .lean()

    return deliveries
}


// ==================== GET DELIVERY BY ID ====================

const getDeliveryByIdService = async (companyId, id) => {

    validateObjectId(id, "delivery ID")

    const delivery = await Delivery.findOne({
        _id: id,
        companyId: companyId
    })

        .populate({
            path: "customerId",
            match: {
                companyId: companyId
            },
            select: "_id name email phone isActive"
        })

        .populate({
            path: "createdBy",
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

        .populate({

            path: "statusHistory.changedBy",

            model: User,

            match: {
                companyId: companyId
            },

            select: "_id name role"
        })

        .lean()

    if (!delivery) {

        throw createError("Delivery not found", 404)
    }

    return delivery
}


// ==================== MERGE ADDRESS UPDATE ====================

const mergeAddressUpdate = (
    existingAddress,
    incomingAddress,
    field
) => {

    validateFields(incomingAddress, addressFields)

    const mergedAddress = {
        ...existingAddress,
        ...incomingAddress
    }

    const physicalAddressFields = [
        "addressLine",
        "city",
        "state",
        "postalCode",
        "country"
    ]

    const addressChanged = physicalAddressFields.some(
        key =>
            incomingAddress[key] !== undefined &&
            incomingAddress[key] !== existingAddress[key]
    )

    if (
        addressChanged &&
        incomingAddress.location === undefined
    ) {

        delete mergedAddress.location
    }

    return validateAddress(
        mergedAddress,
        field
    )
}


// ==================== UPDATE DELIVERY INFORMATION ====================

const updateDeliveryService = async (
    companyId,
    id,
    data
) => {

    validateObjectId(id, "delivery ID")

    validateFields(data, editableDeliveryFields)

    const delivery = await Delivery.findOne({
        _id: id,
        companyId: companyId
    }).lean()

    if (!delivery) {

        throw createError("Delivery not found", 404)
    }

    if (delivery.status !== "created") {

        throw createError(
            "Only deliveries with created status can be updated",
            409
        )
    }

    if (
        delivery.assignedDriver ||
        delivery.assignedVehicle
    ) {

        throw createError(
            "Cannot update a delivery with assigned resources",
            409
        )
    }

    const updates = {}


    // Update customer.

    if (data.customerId !== undefined) {

        validateObjectId(
            data.customerId,
            "customer ID"
        )

        const customer = await verifyCustomer(
            companyId,
            data.customerId
        )

        updates.customerId = customer._id
    }


    // Update pickup address.

    if (data.pickupAddress !== undefined) {

        updates.pickupAddress = mergeAddressUpdate(
            delivery.pickupAddress,
            data.pickupAddress,
            "pickup"
        )
    }


    // Update delivery address.

    if (data.deliveryAddress !== undefined) {

        updates.deliveryAddress = mergeAddressUpdate(
            delivery.deliveryAddress,
            data.deliveryAddress,
            "delivery"
        )
    }


    // Update package details.

    if (data.packageDetails !== undefined) {

        validateFields(
            data.packageDetails,
            packageFields
        )

        const mergedPackage = {
            ...delivery.packageDetails,
            ...data.packageDetails
        }

        updates.packageDetails =
            validatePackageDetails(mergedPackage)
    }


    // Update schedule.

    if (
        data.scheduledPickupAt !== undefined ||
        data.expectedDeliveryAt !== undefined
    ) {

        const scheduledPickupAt =

            data.scheduledPickupAt !== undefined

                ? data.scheduledPickupAt

                : new Date(
                    delivery.scheduledPickupAt
                ).toISOString()

        const expectedDeliveryAt =

            data.expectedDeliveryAt !== undefined

                ? data.expectedDeliveryAt

                : new Date(
                    delivery.expectedDeliveryAt
                ).toISOString()

        const validatedSchedule = validateSchedule(
            scheduledPickupAt,
            expectedDeliveryAt
        )

        updates.scheduledPickupAt =
            validatedSchedule.scheduledPickupAt

        updates.expectedDeliveryAt =
            validatedSchedule.expectedDeliveryAt
    }


    // Update priority.

    if (data.priority !== undefined) {

        updates.priority = validatePriority(
            data.priority
        )
    }


    // Update special instructions.

    if (data.specialInstructions !== undefined) {

        updates.specialInstructions = validateString(
            data.specialInstructions,
            "special instructions",
            1000,
            true
        )
    }


    // Save updated delivery.

    const updatedDelivery = await Delivery.findOneAndUpdate(

        {
            _id: id,
            companyId: companyId,
            status: "created",
            assignedDriver: null,
            assignedVehicle: null,
            updatedAt: delivery.updatedAt
        },

        {
            $set: updates
        },

        {
            returnDocument: "after",
            runValidators: true
        }

    ).lean()

    if (!updatedDelivery) {

        throw createError(
            "Delivery information or status has changed. Please try again",
            409
        )
    }

    return updatedDelivery
}


// ==================== UPDATE DELIVERY STATUS ====================

const updateDeliveryStatusService = async (
    companyId,
    userId,
    id,
    data
) => {

    validateObjectId(id, "delivery ID")

    const {
        status,
        remarks
    } = validateStatusUpdate(data)


    // Find delivery within the authenticated company.

    const delivery = await Delivery.findOne({
        _id: id,
        companyId: companyId
    }).lean()

    if (!delivery) {

        throw createError("Delivery not found", 404)
    }


    // Verify the requested lifecycle transition.

    validateStatusTransition(
        delivery.status,
        status
    )


    // Resource-dependent transitions are reserved
    // for the future dispatch and trip services.

    if (
        delivery.status !== "created" ||
        status !== "cancelled"
    ) {

        throw createError(
            "This status transition requires dispatch and trip management",
            409
        )
    }


    // Prevent cancellation of allocated resources
    // without coordinating their release.

    if (
        delivery.assignedDriver ||
        delivery.assignedVehicle
    ) {

        throw createError(
            "Cannot cancel a delivery with assigned resources through this endpoint",
            409
        )
    }


    // Build status, timestamps and history updates.

    const statusUpdate = buildStatusUpdate(
        status,
        userId,
        remarks
    )


    // Atomically update the delivery and its history.

    const updatedDelivery = await Delivery.findOneAndUpdate(

        {
            _id: id,

            companyId: companyId,

            status: delivery.status,

            assignedDriver: null,

            assignedVehicle: null,

            updatedAt: delivery.updatedAt
        },

        statusUpdate,

        {
            returnDocument: "after",
            runValidators: true
        }

    ).lean()

    if (!updatedDelivery) {

        throw createError(
            "Delivery status or information has changed. Please try again",
            409
        )
    }

    return updatedDelivery
}


// ==================== EXPORTS ====================

module.exports = {
    createDeliveryService,
    getAllDeliveriesService,
    getDeliveryByIdService,
    updateDeliveryService,
    updateDeliveryStatusService
}
