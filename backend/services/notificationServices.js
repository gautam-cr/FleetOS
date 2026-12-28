const mongoose = require("mongoose")

const Notification = require("../models/notificationModel")
const Alert = require("../models/alertModel")

const Company = require("../models/companyModel")
const User = require("../models/userModel")
const Trip = require("../models/tripModel")
const Driver = require("../models/driverModel")
const Delivery = require("../models/deliveryModel")
const Vehicle = require("../models/vehicleModel")

const createError = require("../utils/createError")

const {
    MANAGEMENT_ROLES,
    getNotificationPolicy
} = require("../utils/notificationPolicy")


// ==================== RESOURCE MODELS ====================

const resourceModels = {

    trip: Trip,

    delivery: Delivery,

    driver: Driver,

    vehicle: Vehicle

}


// ==================== VALIDATE NOTIFICATION INPUT ====================

const validateNotificationInput = data => {

    if (
        !data ||
        typeof data !== "object" ||
        Array.isArray(data)
    ) {

        throw createError(
            "Invalid notification data",
            400
        )
    }

    const allowedFields = [

        "companyId",
        "type",
        "resourceId",
        "eventId",
        "alertId"

    ]

    const invalidFields = Object.keys(data).filter(

        field => !allowedFields.includes(field)

    )

    if (invalidFields.length > 0) {

        throw createError(

            `Invalid notification fields: ${invalidFields.join(", ")}`,

            400

        )
    }

    if (!mongoose.isObjectIdOrHexString(data.companyId)) {

        throw createError(
            "Invalid company ID",
            400
        )
    }

    if (!mongoose.isObjectIdOrHexString(data.resourceId)) {

        throw createError(
            "Invalid resource ID",
            400
        )
    }

    if (
        data.alertId != null &&
        !mongoose.isObjectIdOrHexString(data.alertId)
    ) {

        throw createError(
            "Invalid alert ID",
            400
        )
    }

    const policy = getNotificationPolicy(data.type)

    if (!policy) {

        throw createError(
            "Unsupported notification type",
            400
        )
    }

    if (
        typeof data.eventId !== "string" ||

        !/^[a-zA-Z0-9_.:-]{1,100}$/.test(
            data.eventId
        )
    ) {

        throw createError(
            "Valid notification event ID is required",
            400
        )
    }

    return policy
}


// ==================== VERIFY COMPANY AND RESOURCE ====================

const getNotificationResource = async (
    data,
    policy,
    session
) => {

    const company = await Company.findOne({

        _id: data.companyId,

        isActive: true

    }).select("_id").session(session).lean()

    if (!company) {

        throw createError(
            "Active company not found",
            404
        )
    }

    const Model = resourceModels[policy.resourceType]

    const resource = await Model.findOne({

        _id: data.resourceId,

        companyId: company._id

    }).session(session).lean()

    if (!resource) {

        throw createError(
            "Notification resource not found",
            404
        )
    }

    if (data.alertId) {

        const alert = await Alert.findOne({

            _id: data.alertId,

            companyId: company._id,

            resourceType: policy.resourceType,

            resourceId: resource._id

        }).select("_id").session(session).lean()

        if (!alert) {

            throw createError(
                "Related alert not found",
                404
            )
        }
    }

    return resource
}


// ==================== RESOLVE NOTIFICATION RECIPIENTS ====================

const resolveRecipients = async (
    companyId,
    resource,
    policy,
    session
) => {

    const conditions = [

        {
            role: {
                $in: MANAGEMENT_ROLES
            }
        }

    ]


    // Add the assigned driver's user account.

    if (policy.audience === "driver") {

        let driver = null

        if (policy.resourceType === "trip") {

            driver = await Driver.findOne({

                _id: resource.driverId,

                companyId

            }).select("userId").session(session).lean()

        } else if (policy.resourceType === "driver") {

            driver = resource

        }

        if (driver?.userId) {

            conditions.push({

                _id: driver.userId,

                role: "driver"

            })
        }
    }


    // Add only the customer who owns the delivery.

    if (
        policy.audience === "customer" &&
        resource.customerId
    ) {

        conditions.push({

            _id: resource.customerId,

            role: "customer"

        })
    }


    // Every recipient must belong to this company
    // and have an active account.

    const recipients = await User.find({

        companyId,

        isActive: true,

        $or: conditions

    }).select(

        "_id role companyId"

    ).session(session).lean()

    return recipients
}


// ==================== CREATE NOTIFICATIONS ====================

const createNotificationsInTransaction = async (
    data,
    session
) => {

    const policy = validateNotificationInput(data)

    const resource = await getNotificationResource(

        data,

        policy,

        session

    )

    const recipients = await resolveRecipients(

        resource.companyId,

        resource,

        policy,

        session

    )

    const eventKey = [

        data.type,

        policy.resourceType,

        String(resource._id),

        data.eventId

    ].join(":")

    const createdNotifications = []

    let duplicateCount = 0

    const now = new Date()


    for (const recipient of recipients) {

        const filter = {

            companyId: resource.companyId,

            recipientId: recipient._id,

            eventKey

        }

        const notification = new Notification({

            ...filter,

            type: data.type,

            title: policy.title,

            message: policy.message,

            priority: policy.priority,

            resourceType: policy.resourceType,

            resourceId: resource._id,

            alertId: data.alertId || null,

            metadata: {},

            readAt: null,

            createdAt: now,

            updatedAt: now,

            __v: 0

        })


        // Validate the complete document before
        // performing the atomic upsert.

        await notification.validate()

        const document = notification.toObject()

        const result = await Notification.collection.updateOne(

            filter,

            {
                $setOnInsert: document
            },

            {
                upsert: true,

                session
            }

        )

        if (result.upsertedCount === 1) {

            createdNotifications.push(document)

        } else {

            duplicateCount++

        }
    }

    return {

        eventKey,

        recipientCount: recipients.length,

        createdCount: createdNotifications.length,

        duplicateCount,

        notifications: createdNotifications

    }
}


// ==================== PUBLIC SERVICE FUNCTION ====================

const createNotificationsService = async (
    data,
    options = {}
) => {

    // Allow an existing transaction to be reused
    // when notifications are generated by another service.

    if (options.session) {

        if (!options.session.inTransaction()) {

            throw new Error(

                "Notification session must have an active transaction"

            )
        }

        return createNotificationsInTransaction(

            data,

            options.session

        )
    }

    const session = await mongoose.startSession()

    try {

        return await session.withTransaction(

            async () => {

                return createNotificationsInTransaction(

                    data,

                    session

                )

            },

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

    } finally {

        await session.endSession()

    }
}


module.exports = {

    createNotificationsService

}