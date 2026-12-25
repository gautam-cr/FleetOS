
const Vehicle = require("../models/vehicleModel")
const Driver = require("../models/driverModel")
const User = require("../models/userModel")
const createError = require("../utils/createError")
const mongoose = require("mongoose")

const {
    documentTypes,
    getToday,
    validateDocumentNumber,
    validateDocumentExpiry,
    getVehicleDocumentSummary
} = require("../utils/vehicleDocumentUtils")

const {
    buildVehicleQuery
} = require("../utils/vehicleQueryUtils")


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

const vehicleFields = [
    "registrationNumber",
    "vehicleType",
    "manufacturer",
    "model",
    "manufacturingYear",
    "fuelType",
    "chassisNumber",
    "engineNumber",
    "loadCapacityKg",
    "odometerKm"
]

const manualAvailabilityStatuses = [
    "available", "maintenance", "unavailable"
]


// ==================== HELPER FUNCTIONS ====================

const validateVehicleId = (id) => {

    if (!mongoose.isObjectIdOrHexString(id)) {
        throw createError("Invalid vehicle ID", 400)
    }
}

const validateDriverId = (id) => {

    if (!mongoose.isObjectIdOrHexString(id)) {
        throw createError("Invalid driver ID", 400)
    }
}

const validateFields = (data, allowedFields) => {

    if (!data ||
        typeof data !== "object" ||
        Array.isArray(data) ||
        Object.keys(data).length === 0) {

        throw createError("Invalid request body", 400)
    }

    const invalidFields = Object.keys(data).filter(
        field => !allowedFields.includes(field)
    )

    if (invalidFields.length > 0) {

        throw createError(
            "Invalid fields: " + invalidFields.join(", "),
            400
        )
    }
}

const validateString = (value, field, maxLength) => {

    if (typeof value !== "string" ||
        !value.trim() ||
        value.trim().length > maxLength) {

        throw createError("Invalid " + field, 400)
    }

    return value.trim()
}

const normalizeRegistrationNumber = (value) => {

    if (typeof value !== "string") {
        throw createError("Invalid registration number", 400)
    }

    const normalized = value
        .replace(/[\s-]/g, "")
        .toUpperCase()

    if (!/^[A-Z0-9]{4,20}$/.test(normalized)) {
        throw createError("Invalid registration number", 400)
    }

    return normalized
}

const validateManufacturingYear = (value) => {

    const currentYear = new Date().getFullYear()

    if (!Number.isInteger(value) ||
        value < 1900 ||
        value > currentYear) {

        throw createError("Invalid manufacturing year", 400)
    }

    return value
}

const validateNonNegativeNumber = (value, field) => {

    if (typeof value !== "number" ||
        !Number.isFinite(value) ||
        value < 0) {

        throw createError("Invalid " + field, 400)
    }

    return value
}


// ==================== DRIVER ELIGIBILITY ====================

const getEligibleDriver = async (companyId, driverId) => {

    validateDriverId(driverId)

    const driver = await Driver.findOne({
        _id: driverId,
        companyId: companyId
    }).lean()

    if (!driver) {
        throw createError("Driver not found", 404)
    }

    const user = await User.findOne({
        _id: driver.userId,
        companyId: companyId,
        role: "driver"
    })
    .select("_id name email phone role isActive")
    .lean()

    if (!user || !user.isActive) {

        throw createError(
            "Driver account is inactive or invalid",
            403
        )
    }

    if (driver.availabilityStatus !== "available") {
        throw createError("Driver is not available", 409)
    }

    const licenseExpiry = new Date(driver.licenseExpiry)

    if (!driver.licenseExpiry ||
        Number.isNaN(licenseExpiry.getTime()) ||
        licenseExpiry.toISOString().slice(0, 10) < getToday()) {

        throw createError(
            "Driver license has expired or is invalid",
            400
        )
    }

    if (!Array.isArray(driver.licenseCategories) ||
        driver.licenseCategories.length === 0) {

        throw createError(
            "Driver license categories are missing",
            400
        )
    }

    return { driver, user }
}


// ==================== REGISTER VEHICLE ====================

const createVehicleService = async (companyId, data) => {

    validateFields(data, vehicleFields)

    const {
        registrationNumber,
        vehicleType,
        manufacturer,
        model,
        manufacturingYear,
        fuelType,
        chassisNumber,
        engineNumber,
        loadCapacityKg,
        odometerKm = 0
    } = data

    const normalizedRegistration =
        normalizeRegistrationNumber(registrationNumber)

    const normalizedManufacturer =
        validateString(manufacturer, "manufacturer", 100)

    const normalizedModel =
        validateString(model, "model", 100)

    const validatedYear =
        validateManufacturingYear(manufacturingYear)

    if (!vehicleTypes.includes(vehicleType)) {
        throw createError("Invalid vehicle type", 400)
    }

    if (!fuelTypes.includes(fuelType)) {
        throw createError("Invalid fuel type", 400)
    }

    const validatedCapacity =
        validateNonNegativeNumber(
            loadCapacityKg, "load capacity"
        )

    const validatedOdometer =
        validateNonNegativeNumber(
            odometerKm, "odometer reading"
        )

    const optionalFields = {}

    if (chassisNumber !== undefined) {

        optionalFields.chassisNumber =
            validateString(
                chassisNumber, "chassis number", 50
            ).toUpperCase()
    }

    if (engineNumber !== undefined) {

        optionalFields.engineNumber =
            validateString(
                engineNumber, "engine number", 50
            ).toUpperCase()
    }

    const existingVehicle = await Vehicle.findOne({
        companyId: companyId,
        registrationNumber: normalizedRegistration
    })

    if (existingVehicle) {

        throw createError(
            "Vehicle registration number already exists",
            409
        )
    }

    const vehicle = await Vehicle.create({
        companyId: companyId,
        registrationNumber: normalizedRegistration,
        vehicleType: vehicleType,
        manufacturer: normalizedManufacturer,
        model: normalizedModel,
        manufacturingYear: validatedYear,
        fuelType: fuelType,
        loadCapacityKg: validatedCapacity,
        odometerKm: validatedOdometer,
        ...optionalFields,
        assignedDriver: null,
        availabilityStatus: "unavailable",
        isActive: true
    })

    return vehicle
}


// ==================== GET ALL COMPANY VEHICLES ====================

const getAllVehiclesService = async (
    companyId, query = {}
) => {

    const {
        filter,
        sort,
        currentPage,
        limit,
        skip
    } = buildVehicleQuery(companyId, query)

    const [vehicles, totalVehicles] = await Promise.all([

        Vehicle.find(filter)
            .sort(sort)
            .skip(skip)
            .limit(limit)
            .lean(),

        Vehicle.countDocuments(filter)
    ])

    const totalPages = Math.ceil(
        totalVehicles / limit
    )

    // Add dynamically calculated document information.

    const formattedVehicles = vehicles.map(vehicle => {

        const summary =
            getVehicleDocumentSummary(vehicle)

        return {
            ...vehicle,

            isAssigned: Boolean(vehicle.assignedDriver),

            documentSummary: {
                isDocumentEligible:
                    summary.isDocumentEligible,

                missingDocuments:
                    summary.missingDocuments,

                expiredDocuments:
                    summary.expiredDocuments,

                expiringSoonDocuments:
                    summary.expiringSoonDocuments
            }
        }
    })

    return {
        vehicles: formattedVehicles,

        pagination: {
            currentPage: currentPage,
            limit: limit,
            totalVehicles: totalVehicles,
            totalPages: totalPages,
            hasNextPage: currentPage < totalPages,
            hasPreviousPage:
                totalPages > 0 && currentPage > 1
        }
    }
}


// ==================== GET VEHICLE BY ID ====================

const getVehicleByIdService = async (companyId, id) => {

    validateVehicleId(id)

    const vehicle = await Vehicle.findOne({
        _id: id,
        companyId: companyId
    }).lean()

    if (!vehicle) {
        throw createError("Vehicle not found", 404)
    }

    return vehicle
}


// ==================== UPDATE VEHICLE INFORMATION ====================

const updateVehicleService = async (
    companyId, id, data
) => {

    validateVehicleId(id)
    validateFields(data, vehicleFields)

    const vehicle = await getVehicleByIdService(
        companyId, id
    )

    if (!vehicle.isActive) {
        throw createError("Vehicle is deactivated", 403)
    }

    if (["assigned", "on_trip"].includes(
        vehicle.availabilityStatus
    )) {

        throw createError(
            "Cannot update vehicle during an active assignment",
            409
        )
    }

    if (vehicle.assignedDriver) {

        throw createError(
            "Unassign the driver before updating vehicle information",
            409
        )
    }

    const updates = {}

    if (data.registrationNumber !== undefined) {

        const normalizedRegistration =
            normalizeRegistrationNumber(
                data.registrationNumber
            )

        const existingVehicle = await Vehicle.findOne({
            companyId: companyId,
            registrationNumber: normalizedRegistration,
            _id: { $ne: id }
        })

        if (existingVehicle) {

            throw createError(
                "Vehicle registration number already exists",
                409
            )
        }

        updates.registrationNumber =
            normalizedRegistration
    }

    if (data.vehicleType !== undefined) {

        if (!vehicleTypes.includes(data.vehicleType)) {
            throw createError("Invalid vehicle type", 400)
        }

        updates.vehicleType = data.vehicleType
    }

    if (data.manufacturer !== undefined) {

        updates.manufacturer = validateString(
            data.manufacturer, "manufacturer", 100
        )
    }

    if (data.model !== undefined) {

        updates.model = validateString(
            data.model, "model", 100
        )
    }

    if (data.manufacturingYear !== undefined) {

        updates.manufacturingYear =
            validateManufacturingYear(
                data.manufacturingYear
            )
    }

    if (data.fuelType !== undefined) {

        if (!fuelTypes.includes(data.fuelType)) {
            throw createError("Invalid fuel type", 400)
        }

        updates.fuelType = data.fuelType
    }

    if (data.chassisNumber !== undefined) {

        updates.chassisNumber = validateString(
            data.chassisNumber, "chassis number", 50
        ).toUpperCase()
    }

    if (data.engineNumber !== undefined) {

        updates.engineNumber = validateString(
            data.engineNumber, "engine number", 50
        ).toUpperCase()
    }

    if (data.loadCapacityKg !== undefined) {

        updates.loadCapacityKg =
            validateNonNegativeNumber(
                data.loadCapacityKg, "load capacity"
            )
    }

    if (data.odometerKm !== undefined) {

        const validatedOdometer =
            validateNonNegativeNumber(
                data.odometerKm, "odometer reading"
            )

        if (validatedOdometer < vehicle.odometerKm) {

            throw createError(
                "Odometer reading cannot decrease",
                400
            )
        }

        updates.odometerKm = validatedOdometer
    }

    const filter = {
        _id: id,
        companyId: companyId,
        isActive: true,
        assignedDriver: null,
        availabilityStatus: {
            $in: manualAvailabilityStatuses
        },
        updatedAt: vehicle.updatedAt
    }

    if (updates.odometerKm !== undefined) {

        filter.odometerKm = {
            $lte: updates.odometerKm
        }
    }

    const eligibilityFields = vehicleFields.filter(
        field => field !== "odometerKm"
    )

    const eligibilityChanged = eligibilityFields.some(
        field =>
            updates[field] !== undefined &&
            updates[field] !== vehicle[field]
    )

    if (eligibilityChanged) {

        filter.availabilityStatus =
            vehicle.availabilityStatus

        if (vehicle.availabilityStatus === "available") {
            updates.availabilityStatus = "unavailable"
        }
    }

    const updatedVehicle = await Vehicle.findOneAndUpdate(
        filter,
        { $set: updates },
        {
            returnDocument: "after",
            runValidators: true
        }
    )

    if (!updatedVehicle) {

        throw createError(
            "Vehicle information or status has changed. Please try again",
            409
        )
    }

    return updatedVehicle
}


// ==================== GET VEHICLE DOCUMENTS ====================

const getVehicleDocumentsService = async (
    companyId, id
) => {

    const vehicle = await getVehicleByIdService(
        companyId, id
    )

    const documentSummary =
        getVehicleDocumentSummary(vehicle)

    return {
        vehicleId: vehicle._id,
        registrationNumber: vehicle.registrationNumber,
        vehicleType: vehicle.vehicleType,
        fuelType: vehicle.fuelType,
        ...documentSummary
    }
}


// ==================== UPDATE VEHICLE DOCUMENTS ====================

const updateVehicleDocumentsService = async (
    companyId, id, data
) => {

    validateVehicleId(id)
    validateFields(data, documentTypes)

    const vehicle = await getVehicleByIdService(
        companyId, id
    )

    if (!vehicle.isActive) {
        throw createError("Vehicle is deactivated", 403)
    }

    if (["assigned", "on_trip"].includes(
        vehicle.availabilityStatus
    )) {

        throw createError(
            "Cannot update documents during an active assignment",
            409
        )
    }

    const updates = {}

    const mergedDocuments = {
        ...(vehicle.documents || {})
    }

    for (const documentType of Object.keys(data)) {

        const document = data[documentType]

        validateFields(document, [
            "documentNumber",
            "expiryDate"
        ])

        const existingDocument =
            vehicle.documents?.[documentType] || {}

        const documentNumber =
            document.documentNumber !== undefined
                ? validateDocumentNumber(
                    document.documentNumber
                )
                : validateDocumentNumber(
                    existingDocument.documentNumber
                )

        const expiryDate =
            document.expiryDate !== undefined
                ? validateDocumentExpiry(
                    document.expiryDate
                )
                : existingDocument.expiryDate

        if (!expiryDate ||
            Number.isNaN(new Date(expiryDate).getTime())) {

            throw createError(
                "Expiry date is required for " + documentType,
                400
            )
        }

        const updatedDocument = {
            documentNumber: documentNumber,
            expiryDate: expiryDate
        }

        updates["documents." + documentType] =
            updatedDocument

        mergedDocuments[documentType] =
            updatedDocument
    }

    const documentSummary =
        getVehicleDocumentSummary({
            ...vehicle,
            documents: mergedDocuments
        })

    if (!documentSummary.isDocumentEligible &&
        vehicle.availabilityStatus === "available") {

        updates.availabilityStatus = "unavailable"
    }

    const updatedVehicle = await Vehicle.findOneAndUpdate(
        {
            _id: id,
            companyId: companyId,
            isActive: true,
            availabilityStatus: vehicle.availabilityStatus,
            updatedAt: vehicle.updatedAt
        },
        { $set: updates },
        {
            returnDocument: "after",
            runValidators: true
        }
    ).lean()

    if (!updatedVehicle) {

        throw createError(
            "Vehicle information or status has changed. Please try again",
            409
        )
    }

    return {
        vehicle: updatedVehicle,
        documentSummary:
            getVehicleDocumentSummary(updatedVehicle)
    }
}


// ==================== UPDATE VEHICLE AVAILABILITY ====================

const updateVehicleAvailabilityService = async (
    companyId, id, data
) => {

    validateVehicleId(id)

    validateFields(data, ["availabilityStatus"])

    const { availabilityStatus } = data

    if (!manualAvailabilityStatuses.includes(
        availabilityStatus
    )) {

        throw createError(
            "Invalid availability status",
            400
        )
    }

    const vehicle = await getVehicleByIdService(
        companyId, id
    )

    if (!vehicle.isActive) {
        throw createError("Vehicle is deactivated", 403)
    }

    if (["assigned", "on_trip"].includes(
        vehicle.availabilityStatus
    )) {

        throw createError(
            "Cannot change availability during an active assignment",
            409
        )
    }

    const documentSummary =
        getVehicleDocumentSummary(vehicle)

    if (availabilityStatus === "available" &&
        !documentSummary.isDocumentEligible) {

        const reasons = []

        if (documentSummary.missingDocuments.length > 0) {

            reasons.push(
                "Missing documents: " +
                documentSummary.missingDocuments.join(", ")
            )
        }

        if (documentSummary.expiredDocuments.length > 0) {

            reasons.push(
                "Expired documents: " +
                documentSummary.expiredDocuments.join(", ")
            )
        }

        throw createError(
            "Vehicle is not document eligible. " +
            reasons.join(". "),
            400
        )
    }

    const updatedVehicle = await Vehicle.findOneAndUpdate(
        {
            _id: id,
            companyId: companyId,
            isActive: true,
            availabilityStatus: vehicle.availabilityStatus,
            updatedAt: vehicle.updatedAt
        },
        {
            $set: {
                availabilityStatus: availabilityStatus
            }
        },
        {
            returnDocument: "after",
            runValidators: true
        }
    ).lean()

    if (!updatedVehicle) {

        throw createError(
            "Vehicle availability or eligibility has changed. Please try again",
            409
        )
    }

    return {
        vehicle: updatedVehicle,
        documentSummary:
            getVehicleDocumentSummary(updatedVehicle)
    }
}


// ==================== ASSIGN DRIVER ====================

const assignDriverService = async (
    companyId, id, data
) => {

    validateVehicleId(id)
    validateFields(data, ["driverId"])

    const { driverId } = data

    validateDriverId(driverId)

    const vehicle = await getVehicleByIdService(
        companyId, id
    )

    if (!vehicle.isActive) {
        throw createError("Vehicle is deactivated", 403)
    }

    if (vehicle.availabilityStatus !== "available") {
        throw createError("Vehicle is not available", 409)
    }

    if (vehicle.assignedDriver) {

        throw createError(
            "Vehicle already has an assigned driver",
            409
        )
    }

    const documentSummary =
        getVehicleDocumentSummary(vehicle)

    if (!documentSummary.isDocumentEligible) {

        throw createError(
            "Vehicle is not document eligible",
            400
        )
    }

    const { driver, user } = await getEligibleDriver(
        companyId, driverId
    )

    const existingAssignment = await Vehicle.findOne({
        companyId: companyId,
        assignedDriver: driver._id,
        _id: { $ne: id }
    }).lean()

    if (existingAssignment) {

        throw createError(
            "Driver is already assigned to another vehicle",
            409
        )
    }

    const updatedVehicle = await Vehicle.findOneAndUpdate(
        {
            _id: id,
            companyId: companyId,
            isActive: true,
            availabilityStatus: "available",
            assignedDriver: null,
            updatedAt: vehicle.updatedAt
        },
        {
            $set: {
                assignedDriver: driver._id
            }
        },
        {
            returnDocument: "after",
            runValidators: true
        }
    ).lean()

    if (!updatedVehicle) {

        throw createError(
            "Vehicle assignment or eligibility has changed. Please try again",
            409
        )
    }

    return {
        vehicle: updatedVehicle,
        driver: {
            _id: driver._id,
            userId: user._id,
            name: user.name,
            email: user.email,
            phone: user.phone,
            licenseNumber: driver.licenseNumber,
            licenseExpiry: driver.licenseExpiry,
            licenseCategories: driver.licenseCategories,
            availabilityStatus: driver.availabilityStatus
        }
    }
}


// ==================== UNASSIGN DRIVER ====================

const unassignDriverService = async (
    companyId, id, data
) => {

    validateVehicleId(id)

    if (data !== undefined &&
        (
            data === null ||
            typeof data !== "object" ||
            Array.isArray(data) ||
            Object.keys(data).length > 0
        )) {

        throw createError(
            "Request body must be empty",
            400
        )
    }

    const vehicle = await getVehicleByIdService(
        companyId, id
    )

    if (["assigned", "on_trip"].includes(
        vehicle.availabilityStatus
    )) {

        throw createError(
            "Cannot unassign driver during an active operation",
            409
        )
    }

    if (!vehicle.assignedDriver) {

        throw createError(
            "Vehicle does not have an assigned driver",
            409
        )
    }

    const previousDriverId = vehicle.assignedDriver

    const updatedVehicle = await Vehicle.findOneAndUpdate(
        {
            _id: id,
            companyId: companyId,
            assignedDriver: previousDriverId,
            availabilityStatus: {
                $in: manualAvailabilityStatuses
            },
            updatedAt: vehicle.updatedAt
        },
        {
            $set: {
                assignedDriver: null
            }
        },
        {
            returnDocument: "after",
            runValidators: true
        }
    ).lean()

    if (!updatedVehicle) {

        throw createError(
            "Vehicle assignment has changed. Please try again",
            409
        )
    }

    return {
        vehicle: updatedVehicle,
        previousDriverId: previousDriverId
    }
}


// ==================== EXPORTS ====================

module.exports = {
    createVehicleService,
    getAllVehiclesService,
    getVehicleByIdService,
    updateVehicleService,
    getVehicleDocumentsService,
    updateVehicleDocumentsService,
    updateVehicleAvailabilityService,
    assignDriverService,
    unassignDriverService
}
