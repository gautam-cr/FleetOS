
const Delivery = require("../models/deliveryModel")
const createError = require("../utils/createError")

const {
    validateObjectId,
    validateString
} = require("../utils/deliveryValidationUtils")

const {
    buildDeliveryQuery,
    buildPagination
} = require("../utils/deliveryQueryUtils")


// ==================== CUSTOMER STATUS MESSAGES ====================

const customerStatusMessages = {

    created: "Your delivery order has been created",

    assigned: "Your delivery has been assigned for dispatch",

    in_transit: "Your shipment is on its way",

    arrived: "Your shipment has reached its destination",

    delivered: "Your shipment has been delivered successfully",

    cancelled: "Your delivery has been cancelled",

    failed: "Your delivery could not be completed"
}


// ==================== SAFE FIELD SELECTION ====================

const customerDeliveryFields = [

    "_id",
    "trackingNumber",
    "status",
    "priority",
    "pickupAddress",
    "deliveryAddress",
    "packageDetails",
    "scheduledPickupAt",
    "expectedDeliveryAt",
    "pickedUpAt",
    "arrivedAt",
    "deliveredAt",
    "cancelledAt",
    "failedAt",
    "statusHistory.status",
    "statusHistory.changedAt",
    "createdAt",
    "updatedAt"

].join(" ")


// ==================== TRACKING NUMBER VALIDATION ====================

const validateTrackingNumber = (value) => {

    const trackingNumber = validateString(
        value,
        "tracking number",
        50
    ).toUpperCase()

    const trackingPattern =
        /^FOS-\d{8}-[A-F0-9]{16}$/

    if (!trackingPattern.test(trackingNumber)) {

        throw createError(
            "Invalid tracking number format",
            400
        )
    }

    return trackingNumber
}


// ==================== FORMAT CUSTOMER ADDRESS ====================

const formatCustomerAddress = (address) => ({

    contactName: address.contactName,

    contactPhone: address.contactPhone,

    addressLine: address.addressLine,

    city: address.city,

    state: address.state,

    postalCode: address.postalCode,

    country: address.country
})


// ==================== FORMAT CUSTOMER HISTORY ====================

const formatCustomerHistory = (history = []) => {

    return history.map((entry, index) => ({

        sequence: index + 1,

        status: entry.status,

        changedAt: entry.changedAt,

        message:
            customerStatusMessages[entry.status] ||
            "Delivery status updated"
    }))
}


// ==================== FORMAT DELIVERY SUMMARY ====================

const formatDeliverySummary = (delivery) => ({

    deliveryId: delivery._id,

    trackingNumber: delivery.trackingNumber,

    status: delivery.status,

    statusMessage:
        customerStatusMessages[delivery.status] ||
        "Delivery status updated",

    priority: delivery.priority,

    origin: {

        city: delivery.pickupAddress.city,

        state: delivery.pickupAddress.state
    },

    destination: {

        city: delivery.deliveryAddress.city,

        state: delivery.deliveryAddress.state
    },

    scheduledPickupAt: delivery.scheduledPickupAt,

    expectedDeliveryAt: delivery.expectedDeliveryAt,

    createdAt: delivery.createdAt,

    updatedAt: delivery.updatedAt
})


// ==================== FORMAT DELIVERY DETAILS ====================

const formatDeliveryDetails = (delivery) => ({

    ...formatDeliverySummary(delivery),

    pickupAddress: formatCustomerAddress(
        delivery.pickupAddress
    ),

    deliveryAddress: formatCustomerAddress(
        delivery.deliveryAddress
    ),

    packageDetails: {

        description:
            delivery.packageDetails.description,

        weightKg:
            delivery.packageDetails.weightKg,

        quantity:
            delivery.packageDetails.quantity,

        isFragile:
            delivery.packageDetails.isFragile
    },

    actualTimestamps: {

        pickedUpAt: delivery.pickedUpAt,

        arrivedAt: delivery.arrivedAt,

        deliveredAt: delivery.deliveredAt,

        cancelledAt: delivery.cancelledAt,

        failedAt: delivery.failedAt
    },

    statusHistory: formatCustomerHistory(
        delivery.statusHistory
    )
})


// ==================== FIND OWN DELIVERY ====================

const findOwnDelivery = async (
    companyId,
    userId,
    filter
) => {

    const delivery = await Delivery.findOne({

        ...filter,

        companyId: companyId,

        customerId: userId

    })
        .select(customerDeliveryFields)
        .lean()

    if (!delivery) {

        throw createError(
            "Delivery not found",
            404
        )
    }

    return delivery
}


// ==================== GET MY DELIVERIES ====================

const getMyDeliveriesService = async (
    companyId,
    userId,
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

        query,

        userId
    )

    const [
        deliveries,
        totalDeliveries
    ] = await Promise.all([

        Delivery.find(filter)

            .select(
                "_id trackingNumber status priority " +
                "pickupAddress.city pickupAddress.state " +
                "deliveryAddress.city deliveryAddress.state " +
                "scheduledPickupAt expectedDeliveryAt " +
                "createdAt updatedAt"
            )

            .sort(sort)

            .skip(skip)

            .limit(limit)

            .lean(),

        Delivery.countDocuments(filter)
    ])

    return {

        deliveries: deliveries.map(
            formatDeliverySummary
        ),

        pagination: buildPagination(

            currentPage,

            limit,

            totalDeliveries
        )
    }
}


// ==================== GET MY DELIVERY BY ID ====================

const getMyDeliveryByIdService = async (
    companyId,
    userId,
    id
) => {

    validateObjectId(id, "delivery ID")

    const delivery = await findOwnDelivery(

        companyId,

        userId,

        {
            _id: id
        }
    )

    return formatDeliveryDetails(delivery)
}


// ==================== TRACK MY DELIVERY ====================

const trackMyDeliveryService = async (
    companyId,
    userId,
    trackingNumber
) => {

    const normalizedTrackingNumber =
        validateTrackingNumber(trackingNumber)

    const delivery = await findOwnDelivery(

        companyId,

        userId,

        {
            trackingNumber: normalizedTrackingNumber
        }
    )

    return {

        ...formatDeliverySummary(delivery),

        actualTimestamps: {

            pickedUpAt: delivery.pickedUpAt,

            arrivedAt: delivery.arrivedAt,

            deliveredAt: delivery.deliveredAt,

            cancelledAt: delivery.cancelledAt,

            failedAt: delivery.failedAt
        },

        statusHistory: formatCustomerHistory(
            delivery.statusHistory
        )
    }
}


// ==================== GET MY DELIVERY HISTORY ====================

const getMyDeliveryHistoryService = async (
    companyId,
    userId,
    id
) => {

    validateObjectId(id, "delivery ID")

    const delivery = await findOwnDelivery(

        companyId,

        userId,

        {
            _id: id
        }
    )

    const history = formatCustomerHistory(
        delivery.statusHistory
    )

    return {

        deliveryId: delivery._id,

        trackingNumber: delivery.trackingNumber,

        currentStatus: delivery.status,

        totalEvents: history.length,

        latestEvent:

            history.length > 0

                ? history[history.length - 1]

                : null,

        history
    }
}


// ==================== EXPORTS ====================

module.exports = {
    getMyDeliveriesService,
    getMyDeliveryByIdService,
    trackMyDeliveryService,
    getMyDeliveryHistoryService
}
