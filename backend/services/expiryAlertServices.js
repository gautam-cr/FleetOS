const mongoose = require("mongoose")

const Alert = require("../models/alertModel")
const Company = require("../models/companyModel")
const User = require("../models/userModel")
const Driver = require("../models/driverModel")
const Vehicle = require("../models/vehicleModel")

const createError = require("../utils/createError")

const {
    getRequiredDocuments
} = require("../utils/vehicleDocumentUtils")

const {
    createNotificationsService
} = require("./notificationServices")


const WARNING_DAYS = 30

const DAY_MS = 24 * 60 * 60 * 1000

const IST_OFFSET_MS = 330 * 60 * 1000

const ACTIVE_STATUSES = [
    "open",
    "acknowledged"
]

const DOCUMENT_NAMES = {

    license: "Driving license",

    registrationCertificate: "Registration certificate",

    insurance: "Insurance",

    fitnessCertificate: "Fitness certificate",

    permit: "Vehicle permit",

    pollutionCertificate: "Pollution certificate"

}


// ==================== EXPIRY CLASSIFICATION ====================

const getExpiryStatus = (
    expiryDate,
    asOf = new Date()
) => {

    if (!expiryDate) {
        return null
    }

    const expiry = new Date(expiryDate)

    const referenceDate = new Date(asOf)

    if (
        Number.isNaN(expiry.getTime()) ||
        Number.isNaN(referenceDate.getTime())
    ) {

        return null
    }

    const todayString = new Date(

        referenceDate.getTime() + IST_OFFSET_MS

    ).toISOString().slice(0, 10)

    const expiryString = expiry.toISOString().slice(0, 10)

    const daysRemaining = Math.round(

        (

            new Date(expiryString).getTime() -

            new Date(todayString).getTime()

        ) / DAY_MS

    )

    let status = "valid"

    if (daysRemaining < 0) {

        status = "expired"

    } else if (daysRemaining <= WARNING_DAYS) {

        status = "expiring_soon"

    }

    return {

        expiryDate: expiryString,

        daysRemaining,

        status

    }
}


// ==================== TRANSACTION HELPER ====================

const runTransaction = async (
    options,
    callback
) => {

    if (options.session) {

        if (!options.session.inTransaction()) {

            throw createError(
                "Active transaction required",
                500
            )
        }

        return callback(options.session)
    }

    const session = await mongoose.startSession()

    try {

        return await session.withTransaction(

            () => callback(session),

            {

                readConcern: {
                    level: "snapshot"
                },

                writeConcern: {
                    w: "majority"
                },

                readPreference: "primary"

            }

        )

    } finally {

        await session.endSession()

    }
}


// ==================== COMPANY VALIDATION ====================

const verifyCompany = async (
    companyId,
    session
) => {

    if (!mongoose.isObjectIdOrHexString(companyId)) {

        throw createError("Invalid company ID", 400)
    }

    const company = await Company.exists({

        _id: companyId,

        isActive: true

    }).session(session)

    if (!company) {

        throw createError(
            "Active company not found",
            404
        )
    }
}


// ==================== RESOLVE EXPIRY ALERT ====================

const resolveAlert = async (
    alert,
    reason,
    session
) => {

    alert.status = "resolved"

    alert.resolvedAt = new Date()

    alert.resolvedBy = null

    alert.resolutionReason = reason

    await alert.save({ session })
}


// ==================== PROCESS EXPIRY CONDITION ====================

const processExpiryCondition = async (
    data,
    session
) => {

    const {

        companyId,

        resourceType,

        resourceId,

        documentType,

        expiryDate,

        reference,

        asOf

    } = data

    const expiry = getExpiryStatus(

        expiryDate,

        asOf

    )


    // Missing documents are handled by existing eligibility
    // validation. Do not incorrectly resolve their alerts.

    if (!expiry) {

        return {

            documentType,

            action: "skipped_missing_expiry"

        }
    }

    const deduplicationKey =

        `expiry:${resourceType}:${resourceId}:${documentType}`

    let alert = await Alert.findOne({

        companyId,

        deduplicationKey,

        status: {
            $in: ACTIVE_STATUSES
        }

    }).session(session)


    // Document is no longer near expiry.

    if (expiry.status === "valid") {

        if (alert) {

            await resolveAlert(

                alert,

                "Document renewed or expiry condition cleared",

                session

            )

            return {

                documentType,

                action: "resolved",

                alertId: alert._id

            }
        }

        return {

            documentType,

            action: "valid"

        }
    }


    // If the expiry date changed but is still within the
    // warning period, close the previous alert episode.

    if (

        alert &&

        alert.metadata?.expiryDate !== expiry.expiryDate

    ) {

        await resolveAlert(

            alert,

            "Document expiry date updated",

            session

        )

        alert = null
    }

    const expired = expiry.status === "expired"

    let type

    if (resourceType === "driver") {

        type = expired

            ? "license_expired"

            : "license_expiring"

    } else {

        type = expired

            ? "vehicle_document_expired"

            : "vehicle_document_expiring"

    }

    const severity = expired

        ? "critical"

        : "high"

    const documentName = DOCUMENT_NAMES[documentType]

    const title = expired

        ? `${documentName} expired`

        : `${documentName} expiring soon`

    const message = expired

        ? `${documentName} for ${reference} expired on ${expiry.expiryDate}.`

        : `${documentName} for ${reference} expires on ${expiry.expiryDate}. ${expiry.daysRemaining} day(s) remaining.`

    let action

    let shouldNotify = false


    // ==================== EXISTING ALERT ====================

    if (alert) {

        const stageChanged = alert.type !== type

        if (stageChanged) {

            alert.type = type

            alert.severity = severity

            alert.triggerCount += 1

            alert.lastTriggeredAt = new Date()

            shouldNotify = true
        }

        alert.title = title

        alert.message = message

        alert.metadata = {

            ...alert.metadata,

            documentType,

            expiryDate: expiry.expiryDate,

            daysRemaining: expiry.daysRemaining

        }

        await alert.save({ session })

        action = stageChanged

            ? "escalated"

            : "unchanged"

    } else {


        // ==================== NEW ALERT ====================

        alert = new Alert({

            companyId,

            type,

            title,

            message,

            severity,

            status: "open",

            resourceType,

            resourceId,

            deduplicationKey,

            metadata: {

                documentType,

                expiryDate: expiry.expiryDate,

                daysRemaining: expiry.daysRemaining

            }

        })

        await alert.save({ session })

        action = "opened"

        shouldNotify = true
    }


    // ==================== GENERATE NOTIFICATIONS ====================

    if (shouldNotify) {

        const eventId = [

            "expiry",

            documentType,

            expiry.expiryDate,

            String(alert._id),

            expiry.status

        ].join(":")

        await createNotificationsService({

            companyId,

            type,

            resourceId,

            alertId: alert._id,

            eventId

        }, {

            session

        })
    }

    return {

        documentType,

        action,

        alertId: alert._id,

        status: expiry.status,

        daysRemaining: expiry.daysRemaining

    }
}


// ==================== DRIVER LICENSE EXPIRY ====================

const evaluateDriverExpiryService = async (
    companyId,
    driverId,
    options = {}
) => {

    if (!mongoose.isObjectIdOrHexString(driverId)) {

        throw createError("Invalid driver ID", 400)
    }

    return runTransaction(options, async session => {

        await verifyCompany(

            companyId,

            session

        )

        const driver = await Driver.findOne({

            _id: driverId,

            companyId

        }).session(session).lean()

        if (!driver) {

            throw createError("Driver not found", 404)
        }

        const user = await User.findOne({

            _id: driver.userId,

            companyId,

            role: "driver",

            isActive: true

        }).select("name").session(session).lean()

        if (!user) {

            return {

                action: "skipped_inactive"

            }
        }

        return processExpiryCondition({

            companyId: driver.companyId,

            resourceType: "driver",

            resourceId: driver._id,

            documentType: "license",

            expiryDate: driver.licenseExpiry,

            reference: user.name || "driver",

            asOf: options.asOf || new Date()

        }, session)

    })
}


// ==================== VEHICLE DOCUMENT EXPIRY ====================

const evaluateVehicleExpiryService = async (
    companyId,
    vehicleId,
    options = {}
) => {

    if (!mongoose.isObjectIdOrHexString(vehicleId)) {

        throw createError("Invalid vehicle ID", 400)
    }

    return runTransaction(options, async session => {

        await verifyCompany(

            companyId,

            session

        )

        const vehicle = await Vehicle.findOne({

            _id: vehicleId,

            companyId

        }).session(session).lean()

        if (!vehicle) {

            throw createError("Vehicle not found", 404)
        }

        if (!vehicle.isActive) {

            return [

                {
                    action: "skipped_inactive"
                }

            ]
        }

        const requiredDocuments = getRequiredDocuments(

            vehicle

        )

        const results = []

        for (const documentType of requiredDocuments) {

            const document = vehicle.documents?.[documentType]

            if (
                !document?.documentNumber ||
                !document?.expiryDate
            ) {

                results.push({

                    documentType,

                    action: "skipped_missing_expiry"

                })

                continue
            }

            const result = await processExpiryCondition({

                companyId: vehicle.companyId,

                resourceType: "vehicle",

                resourceId: vehicle._id,

                documentType,

                expiryDate: document.expiryDate,

                reference: vehicle.registrationNumber,

                asOf: options.asOf || new Date()

            }, session)

            results.push(result)
        }

        return results

    })
}


// ==================== SCAN COMPANY RESOURCES ====================

const scanCompanyExpiryAlertsService = async companyId => {

    if (!mongoose.isObjectIdOrHexString(companyId)) {
        throw createError("Invalid company ID", 400)
    }

    const company = await Company.exists({

        _id: companyId,

        isActive: true

    })

    if (!company) {

        throw createError(
            "Active company not found",
            404
        )
    }

    const drivers = await Driver.find({

        companyId

    }).select("_id").lean()

    const vehicles = await Vehicle.find({

        companyId,

        isActive: true

    }).select("_id").lean()

    const summary = {

        driversScanned: 0,

        vehiclesScanned: 0,

        actions: {},

        errors: []

    }

    const asOf = new Date()

    const countAction = action => {

        summary.actions[action] =

            (summary.actions[action] || 0) + 1

    }

    for (const driver of drivers) {

        try {

            const result = await evaluateDriverExpiryService(

                companyId,

                driver._id,

                { asOf }

            )

            countAction(result.action)

            summary.driversScanned++

        } catch (error) {

            summary.errors.push({

                resourceType: "driver",

                resourceId: driver._id,

                message: error.message

            })
        }
    }

    for (const vehicle of vehicles) {

        try {

            const results = await evaluateVehicleExpiryService(

                companyId,

                vehicle._id,

                { asOf }

            )

            for (const result of results) {

                countAction(result.action)

            }

            summary.vehiclesScanned++

        } catch (error) {

            summary.errors.push({

                resourceType: "vehicle",

                resourceId: vehicle._id,

                message: error.message

            })
        }
    }

    return summary
}


module.exports = {

    getExpiryStatus,

    evaluateDriverExpiryService,

    evaluateVehicleExpiryService,

    scanCompanyExpiryAlertsService

}