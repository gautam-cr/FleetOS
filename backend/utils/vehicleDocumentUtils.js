
const createError = require("./createError")


// ==================== DOCUMENT TYPES ====================

const documentTypes = [
    "registrationCertificate",
    "insurance",
    "fitnessCertificate",
    "permit",
    "pollutionCertificate"
]


// ==================== CURRENT DATE (IST) ====================

const getToday = () => {

    return new Date(
        Date.now() + 330 * 60 * 1000
    ).toISOString().slice(0, 10)
}


// ==================== DATE VALIDATION ====================

const isValidDate = (value) => {

    if (typeof value !== "string" ||
        !/^\d{4}-\d{2}-\d{2}$/.test(value)) {

        return false
    }

    const date = new Date(value)

    return !Number.isNaN(date.getTime()) &&
        date.toISOString().slice(0, 10) === value
}


// ==================== DOCUMENT NUMBER VALIDATION ====================

const validateDocumentNumber = (value) => {

    if (typeof value !== "string" ||
        !value.trim() ||
        value.trim().length > 100) {

        throw createError(
            "Invalid document number",
            400
        )
    }

    return value.trim().toUpperCase()
}


// ==================== EXPIRY DATE VALIDATION ====================

const validateDocumentExpiry = (value) => {

    if (!isValidDate(value)) {

        throw createError(
            "Invalid document expiry date",
            400
        )
    }

    if (value < getToday()) {

        throw createError(
            "Document expiry date cannot be in the past",
            400
        )
    }

    return new Date(value)
}


// ==================== REQUIRED DOCUMENTS ====================

const getRequiredDocuments = (vehicle) => {

    const requiredDocuments = [
        "registrationCertificate",
        "insurance"
    ]

    const commercialVehicleTypes = [
        "three_wheeler",
        "pickup",
        "mini_truck",
        "truck",
        "heavy_truck",
        "van"
    ]

    if (commercialVehicleTypes.includes(
        vehicle.vehicleType
    )) {

        requiredDocuments.push(
            "fitnessCertificate",
            "permit"
        )
    }

    if (vehicle.fuelType !== "electric") {

        requiredDocuments.push(
            "pollutionCertificate"
        )
    }

    return requiredDocuments
}


// ==================== CALCULATE DOCUMENT STATUS ====================

const getDocumentStatus = (
    document,
    isRequired
) => {

    if (!document ||
        !document.documentNumber ||
        !document.expiryDate) {

        return {

            status: isRequired
                ? "missing"
                : "not_applicable",

            daysRemaining: null,

            isValid: !isRequired,

            isRequired: isRequired
        }
    }

    const expiryDate = new Date(
        document.expiryDate
    )

    if (Number.isNaN(expiryDate.getTime())) {

        return {

            status: "missing",

            daysRemaining: null,

            isValid: false,

            isRequired: isRequired
        }
    }

    const today = new Date(getToday())

    const expiry = new Date(
        expiryDate.toISOString().slice(0, 10)
    )

    const daysRemaining = Math.round(

        (expiry.getTime() - today.getTime()) /

        (1000 * 60 * 60 * 24)
    )

    let status = "valid"

    if (daysRemaining < 0) {

        status = "expired"

    } else if (daysRemaining <= 30) {

        status = "expiring_soon"
    }

    return {

        status: status,

        daysRemaining: daysRemaining,

        isValid: daysRemaining >= 0,

        isRequired: isRequired
    }
}


// ==================== VEHICLE DOCUMENT SUMMARY ====================

const getVehicleDocumentSummary = (vehicle) => {

    const requiredDocuments =
        getRequiredDocuments(vehicle)

    const documents = {}

    const missingDocuments = []

    const expiredDocuments = []

    const expiringSoonDocuments = []


    for (const documentType of documentTypes) {

        const document =
            vehicle.documents?.[documentType]

        const isRequired =
            requiredDocuments.includes(documentType)

        const result = getDocumentStatus(
            document,
            isRequired
        )

        documents[documentType] = {

            documentNumber:
                document?.documentNumber || null,

            expiryDate:
                document?.expiryDate || null,

            ...result
        }


        if (isRequired &&
            result.status === "missing") {

            missingDocuments.push(documentType)
        }


        if (isRequired &&
            result.status === "expired") {

            expiredDocuments.push(documentType)
        }


        if (isRequired &&
            result.status === "expiring_soon") {

            expiringSoonDocuments.push(documentType)
        }
    }


    const isDocumentEligible =
        requiredDocuments.every(
            documentType =>
                documents[documentType].isValid
        )


    return {

        isDocumentEligible: isDocumentEligible,

        requiredDocuments: requiredDocuments,

        missingDocuments: missingDocuments,

        expiredDocuments: expiredDocuments,

        expiringSoonDocuments:
            expiringSoonDocuments,

        documents: documents
    }
}


// ==================== EXPORTS ====================

module.exports = {
    documentTypes,
    getToday,
    isValidDate,
    validateDocumentNumber,
    validateDocumentExpiry,
    getRequiredDocuments,
    getDocumentStatus,
    getVehicleDocumentSummary
}
