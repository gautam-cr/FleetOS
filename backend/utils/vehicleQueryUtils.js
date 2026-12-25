
const createError = require("./createError")

const {
    documentTypes,
    getToday
} = require("./vehicleDocumentUtils")


// ==================== CONSTANTS ====================

const vehicleTypes = [
    "two_wheeler", "three_wheeler", "car",
    "van", "pickup", "mini_truck",
    "truck", "heavy_truck"
]

const fuelTypes = [
    "petrol", "diesel", "cng",
    "electric", "hybrid", "lpg"
]

const availabilityStatuses = [
    "available", "assigned", "on_trip",
    "maintenance", "unavailable"
]

const documentStatuses = [
    "valid", "missing", "expired",
    "expiring_soon"
]

const commercialVehicleTypes = [
    "three_wheeler", "pickup", "mini_truck",
    "truck", "heavy_truck", "van"
]

const sortOptions = {
    newest: { createdAt: -1, _id: -1 },
    oldest: { createdAt: 1, _id: 1 },
    registration_asc: { registrationNumber: 1, _id: 1 },
    registration_desc: { registrationNumber: -1, _id: -1 },
    odometer_asc: { odometerKm: 1, _id: 1 },
    odometer_desc: { odometerKm: -1, _id: -1 },
    capacity_asc: { loadCapacityKg: 1, _id: 1 },
    capacity_desc: { loadCapacityKg: -1, _id: -1 }
}


// ==================== PAGINATION VALIDATION ====================

const parsePositiveInteger = (value, field, max) => {

    if (typeof value !== "string" ||
        !/^[1-9]\d*$/.test(value)) {

        throw createError("Invalid " + field, 400)
    }

    const number = Number(value)

    if (!Number.isSafeInteger(number) || number > max) {

        throw createError(
            field + " cannot exceed " + max,
            400
        )
    }

    return number
}


// ==================== BOOLEAN VALIDATION ====================

const parseBoolean = (value, field) => {

    if (value === "true") return true

    if (value === "false") return false

    throw createError(
        field + " must be true or false",
        400
    )
}


// ==================== ESCAPE REGEX ====================

const escapeRegex = (value) => {

    return value.replace(
        /[.*+?^${}()|[\]\\]/g,
        "\\$&"
    )
}


// ==================== DOCUMENT APPLICABILITY ====================

const getDocumentRequirement = (documentType) => {

    if (["fitnessCertificate", "permit"].includes(
        documentType
    )) {

        return {
            vehicleType: {
                $in: commercialVehicleTypes
            }
        }
    }

    if (documentType === "pollutionCertificate") {

        return {
            fuelType: {
                $ne: "electric"
            }
        }
    }

    return {}
}


// ==================== DOCUMENT STATUS FILTER ====================

const buildDocumentStatusFilter = (status) => {

    const today = new Date(getToday())

    // Exclusive upper boundary:
    // today through the next 30 calendar days.

    const warningEnd = new Date(
        today.getTime() + 31 * 86400000
    )

    const missingConditions = []
    const expiredConditions = []
    const expiringConditions = []

    for (const documentType of documentTypes) {

        const requirement =
            getDocumentRequirement(documentType)

        const numberField =
            "documents." + documentType + ".documentNumber"

        const expiryField =
            "documents." + documentType + ".expiryDate"

        const completeDocument = {
            [numberField]: {
                $type: "string",
                $ne: ""
            },
            [expiryField]: {
                $type: "date"
            }
        }

        missingConditions.push({
            $and: [
                requirement,
                {
                    $nor: [completeDocument]
                }
            ]
        })

        expiredConditions.push({
            $and: [
                requirement,
                completeDocument,
                {
                    [expiryField]: {
                        $lt: today
                    }
                }
            ]
        })

        expiringConditions.push({
            $and: [
                requirement,
                completeDocument,
                {
                    [expiryField]: {
                        $gte: today,
                        $lt: warningEnd
                    }
                }
            ]
        })
    }

    if (status === "missing") {

        return {
            $or: missingConditions
        }
    }

    if (status === "expired") {

        return {
            $or: expiredConditions
        }
    }

    if (status === "expiring_soon") {

        return {
            $or: expiringConditions
        }
    }

    // All required documents must exist and
    // have more than 30 days remaining.

    return {
        $nor: [
            ...missingConditions,
            ...expiredConditions,
            ...expiringConditions
        ]
    }
}


// ==================== BUILD VEHICLE QUERY ====================

const buildVehicleQuery = (companyId, query = {}) => {

    const allowedQueries = [
        "search",
        "vehicleType",
        "fuelType",
        "availabilityStatus",
        "documentStatus",
        "isAssigned",
        "isActive",
        "page",
        "limit",
        "sort"
    ]

    const invalidQueries = Object.keys(query).filter(
        field => !allowedQueries.includes(field)
    )

    if (invalidQueries.length > 0) {

        throw createError(
            "Invalid query parameters: " +
            invalidQueries.join(", "),
            400
        )
    }

    const {
        search = "",
        vehicleType,
        fuelType,
        availabilityStatus,
        documentStatus,
        isAssigned,
        isActive,
        page = "1",
        limit = "10",
        sort = "newest"
    } = query

    const currentPage = parsePositiveInteger(
        page, "page", 10000
    )

    const pageLimit = parsePositiveInteger(
        limit, "limit", 100
    )

    if (typeof sort !== "string" ||
        !Object.prototype.hasOwnProperty.call(
            sortOptions, sort
        )) {

        throw createError("Invalid sort option", 400)
    }

    const filter = {
        companyId: companyId
    }

    const conditions = []


    // ==================== SEARCH ====================

    if (typeof search !== "string" ||
        search.trim().length > 100) {

        throw createError("Invalid search value", 400)
    }

    const searchValue = search.trim()

    if (searchValue) {

        const searchRegex = new RegExp(
            escapeRegex(searchValue),
            "i"
        )

        const normalizedRegistration =
            searchValue.replace(/[\s-]/g, "")

        const searchConditions = [
            { manufacturer: searchRegex },
            { model: searchRegex },
            { chassisNumber: searchRegex },
            { engineNumber: searchRegex }
        ]

        if (normalizedRegistration) {

            searchConditions.push({
                registrationNumber: new RegExp(
                    escapeRegex(normalizedRegistration),
                    "i"
                )
            })
        }

        conditions.push({
            $or: searchConditions
        })
    }


    // ==================== VEHICLE TYPE ====================

    if (vehicleType !== undefined) {

        if (!vehicleTypes.includes(vehicleType)) {
            throw createError("Invalid vehicle type", 400)
        }

        filter.vehicleType = vehicleType
    }


    // ==================== FUEL TYPE ====================

    if (fuelType !== undefined) {

        if (!fuelTypes.includes(fuelType)) {
            throw createError("Invalid fuel type", 400)
        }

        filter.fuelType = fuelType
    }


    // ==================== AVAILABILITY ====================

    if (availabilityStatus !== undefined) {

        if (!availabilityStatuses.includes(
            availabilityStatus
        )) {

            throw createError(
                "Invalid availability status",
                400
            )
        }

        filter.availabilityStatus = availabilityStatus
    }


    // ==================== ACCOUNT STATUS ====================

    if (isActive !== undefined) {

        filter.isActive = parseBoolean(
            isActive, "isActive"
        )
    }


    // ==================== DRIVER ALLOCATION ====================

    if (isAssigned !== undefined) {

        const assigned = parseBoolean(
            isAssigned, "isAssigned"
        )

        filter.assignedDriver = assigned
            ? { $type: "objectId" }
            : null
    }


    // ==================== DOCUMENT STATUS ====================

    if (documentStatus !== undefined) {

        if (!documentStatuses.includes(documentStatus)) {

            throw createError(
                "Invalid document status",
                400
            )
        }

        conditions.push(
            buildDocumentStatusFilter(documentStatus)
        )
    }


    // Combine search and document filters safely.

    if (conditions.length > 0) {

        filter.$and = conditions
    }

    return {
        filter: filter,
        sort: sortOptions[sort],
        currentPage: currentPage,
        limit: pageLimit,
        skip: (currentPage - 1) * pageLimit
    }
}


// ==================== EXPORTS ====================

module.exports = {
    buildVehicleQuery
}
