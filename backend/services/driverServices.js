const Driver = require("../models/driverModel")
const Trip = require("../models/tripModel")
const User = require("../models/userModel")
const createError = require("../utils/createError")
const mongoose = require("mongoose")


// ==================== HELPER FUNCTIONS ====================

const getToday = () => {
    return new Date(
        Date.now() + 330 * 60 * 1000
    ).toISOString().slice(0, 10)
}


const isValidDate = (value) => {

    if (typeof value !== "string" ||
        !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
        return false
    }

    const date = new Date(value)

    return !Number.isNaN(date.getTime()) &&
        date.toISOString().slice(0, 10) === value
}


const validateDriverId = (id) => {

    if (!mongoose.isObjectIdOrHexString(id)) {
        throw createError("Invalid driver ID", 400)
    }
}


const validateFields = (data, allowedFields) => {

    if (!data || typeof data !== "object" ||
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


const normalizeLicenseNumber = (value) => {

    if (typeof value !== "string" ||
        !value.trim() ||
        value.trim().length > 50) {
        throw createError("Invalid license number", 400)
    }

    return value.trim().toUpperCase()
}


const normalizeLicenseCategories = (categories) => {

    if (!Array.isArray(categories) ||
        categories.length === 0 ||
        categories.length > 10 ||
        !categories.every(category =>
            typeof category === "string" &&
            category.trim().length > 0 &&
            category.trim().length <= 30
        )) {
        throw createError("Invalid license categories", 400)
    }

    return [
        ...new Set(
            categories.map(category =>
                category.trim().toUpperCase()
            )
        )
    ]
}


const validateLicenseExpiry = (value) => {

    if (!isValidDate(value)) {
        throw createError("Invalid license expiry date", 400)
    }

    if (value < getToday()) {
        throw createError("Driving license has expired", 400)
    }

    return new Date(value)
}


const validateJoiningDate = (value) => {

    if (!isValidDate(value)) {
        throw createError("Invalid joining date", 400)
    }

    if (value > getToday()) {
        throw createError(
            "Joining date cannot be in the future",
            400
        )
    }

    return new Date(value)
}


const getLicenseStatus = (licenseExpiry) => {

    const today = new Date(getToday())

    const expiry = new Date(
        new Date(licenseExpiry).toISOString().slice(0, 10)
    )

    const daysRemaining = Math.round(
        (expiry.getTime() - today.getTime()) /
        (1000 * 60 * 60 * 24)
    )

    let status = "valid"

    if (daysRemaining < 0) {
        status = "expired"
    }
    else if (daysRemaining <= 30) {
        status = "expiring_soon"
    }

    return {
        status,
        daysRemaining,
        isValid: daysRemaining >= 0
    }
}


// ==================== PAGINATION HELPERS ====================

const parsePositiveInteger = (value, field, max) => {

    if (typeof value !== "string" ||
        !/^[1-9]\d*$/.test(value)) {
        throw createError("Invalid " + field, 400)
    }

    const number = Number(value)

    if (!Number.isSafeInteger(number) ||
        number > max) {
        throw createError("Invalid " + field, 400)
    }

    return number
}


const escapeRegex = (value) => {
    return value.replace(
        /[.*+?^${}()|[\]\\]/g,
        "\\$&"
    )
}


// ==================== CREATE DRIVER ====================

const createDriverService = async (companyId, data) => {

    validateFields(data, [
        "userId",
        "licenseNumber",
        "licenseExpiry",
        "licenseCategories",
        "joiningDate"
    ])

    const {
        userId,
        licenseNumber,
        licenseExpiry,
        licenseCategories,
        joiningDate
    } = data

    if (typeof userId !== "string" ||
        !mongoose.isObjectIdOrHexString(userId)) {
        throw createError("Invalid user ID", 400)
    }

    const normalizedLicense =
        normalizeLicenseNumber(licenseNumber)

    const normalizedCategories =
        normalizeLicenseCategories(licenseCategories)

    const expiry = validateLicenseExpiry(licenseExpiry)

    const joining = validateJoiningDate(joiningDate)

    const user = await User.findOne({
        _id: userId,
        companyId: companyId
    })

    if (!user) {
        throw createError("User not found", 404)
    }

    if (user.role !== "driver") {
        throw createError(
            "User must have the driver role",
            400
        )
    }

    if (!user.isActive) {
        throw createError(
            "Driver account is deactivated",
            403
        )
    }

    const existingDriver = await Driver.findOne({
        userId: userId,
        companyId: companyId
    })

    if (existingDriver) {
        throw createError(
            "Driver profile already exists",
            409
        )
    }

    const existingLicense = await Driver.findOne({
        companyId: companyId,
        licenseNumber: normalizedLicense
    })

    if (existingLicense) {
        throw createError(
            "License number already registered",
            409
        )
    }

    const driver = await Driver.create({
        userId: userId,
        companyId: companyId,
        licenseNumber: normalizedLicense,
        licenseExpiry: expiry,
        licenseCategories: normalizedCategories,
        joiningDate: joining,
        availabilityStatus: "off_duty"
    })

    return driver
}


// ==================== GET ALL DRIVERS ====================

const getAllDriversService = async (
    companyId, query = {}
) => {

    const {
        search = "",
        availabilityStatus,
        licenseStatus,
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

    const skip = (currentPage - 1) * pageLimit

    if (typeof search !== "string" ||
        search.length > 100) {
        throw createError("Invalid search value", 400)
    }

    const allowedAvailabilityStatuses = [
        "available",
        "assigned",
        "on_trip",
        "off_duty",
        "unavailable"
    ]

    const allowedLicenseStatuses = [
        "valid",
        "expired",
        "expiring_soon"
    ]

    const sortOptions = {
        newest: {
            createdAt: -1,
            _id: -1
        },
        oldest: {
            createdAt: 1,
            _id: 1
        },
        name_asc: {
            "userId.name": 1,
            _id: 1
        },
        name_desc: {
            "userId.name": -1,
            _id: 1
        },
        expiry_asc: {
            licenseExpiry: 1,
            _id: 1
        },
        expiry_desc: {
            licenseExpiry: -1,
            _id: 1
        }
    }

    if (typeof sort !== "string" ||
        !Object.hasOwn(sortOptions, sort)) {
        throw createError("Invalid sort option", 400)
    }

    // Aggregation does not automatically cast ObjectIds.

    const tenantId = new mongoose.Types.ObjectId(
        companyId
    )

    const driverFilter = {
        companyId: tenantId
    }

    const userFilter = {
        "userId.companyId": tenantId,
        "userId.role": "driver"
    }


    // ==================== AVAILABILITY FILTER ====================

    if (availabilityStatus !== undefined) {

        if (!allowedAvailabilityStatuses.includes(
            availabilityStatus
        )) {
            throw createError(
                "Invalid availability status",
                400
            )
        }

        driverFilter.availabilityStatus =
            availabilityStatus
    }


    // ==================== LICENSE STATUS FILTER ====================

    const today = new Date(getToday())

    const warningDate = new Date(
        today.getTime() + 30 * 24 * 60 * 60 * 1000
    )

    if (licenseStatus !== undefined) {

        if (!allowedLicenseStatuses.includes(
            licenseStatus
        )) {
            throw createError(
                "Invalid license status",
                400
            )
        }

        if (licenseStatus === "expired") {

            driverFilter.licenseExpiry = {
                $lt: today
            }
        }

        else if (licenseStatus === "expiring_soon") {

            driverFilter.licenseExpiry = {
                $gte: today,
                $lte: warningDate
            }
        }

        else if (licenseStatus === "valid") {

            driverFilter.licenseExpiry = {
                $gt: warningDate
            }
        }
    }


    // ==================== ACCOUNT STATUS FILTER ====================

    if (isActive !== undefined) {

        if (isActive !== "true" &&
            isActive !== "false") {
            throw createError(
                "Invalid account status",
                400
            )
        }

        userFilter["userId.isActive"] =
            isActive === "true"
    }


    // ==================== SEARCH FILTER ====================

    if (search.trim()) {

        const searchRegex = new RegExp(
            escapeRegex(search.trim()),
            "i"
        )

        userFilter.$or = [
            {
                "userId.name": searchRegex
            },
            {
                "userId.email": searchRegex
            },
            {
                "userId.phone": searchRegex
            },
            {
                licenseNumber: searchRegex
            }
        ]
    }


    // ==================== AGGREGATION ====================

    const result = await Driver.aggregate([

        {
            $match: driverFilter
        },

        {
            $lookup: {
                from: User.collection.name,
                localField: "userId",
                foreignField: "_id",
                pipeline: [
                    {
                        $project: {
                            _id: 1,
                            name: 1,
                            email: 1,
                            phone: 1,
                            role: 1,
                            companyId: 1,
                            isActive: 1
                        }
                    }
                ],
                as: "userId"
            }
        },

        {
            $unwind: "$userId"
        },

        {
            $match: userFilter
        },

        {
            $facet: {

                drivers: [
                    {
                        $sort: sortOptions[sort]
                    },
                    {
                        $skip: skip
                    },
                    {
                        $limit: pageLimit
                    },
                    {
                        $project: {
                            "userId.companyId": 0
                        }
                    }
                ],

                metadata: [
                    {
                        $count: "totalDrivers"
                    }
                ]
            }
        }
    ])


    // ==================== FORMAT RESPONSE ====================

    const drivers = (
        result[0]?.drivers || []
    ).map(driver => ({
        ...driver,
        licenseStatus: getLicenseStatus(
            driver.licenseExpiry
        )
    }))

    const totalDrivers =
        result[0]?.metadata[0]?.totalDrivers || 0

    const totalPages = Math.ceil(
        totalDrivers / pageLimit
    )

    return {
        drivers: drivers,
        pagination: {
            currentPage: currentPage,
            limit: pageLimit,
            totalDrivers: totalDrivers,
            totalPages: totalPages,
            hasNextPage: currentPage < totalPages,
            hasPreviousPage: currentPage > 1
        }
    }
}


// ==================== GET DRIVER BY ID ====================

const getDriverByIdService = async (companyId, id) => {

    validateDriverId(id)

    const driver = await Driver.findOne({
        _id: id,
        companyId: companyId
    })
    .populate({
        path: "userId",
        select: "_id name email phone role isActive",
        match: {
            companyId: companyId,
            role: "driver"
        }
    })

    if (!driver || !driver.userId) {
        throw createError("Driver not found", 404)
    }

    return driver
}


// ==================== UPDATE DRIVER ====================

const updateDriverService = async (companyId, id, data) => {

    validateDriverId(id)

    validateFields(data, [
        "joiningDate",
        "licenseCategories"
    ])

    const updates = {}

    if (data.joiningDate !== undefined) {

        updates.joiningDate =
            validateJoiningDate(data.joiningDate)
    }

    if (data.licenseCategories !== undefined) {

        updates.licenseCategories =
            normalizeLicenseCategories(data.licenseCategories)
    }

    const driver = await Driver.findOneAndUpdate(
        {
            _id: id,
            companyId: companyId
        },
        {
            $set: updates
        },
        {
            returnDocument: "after",
            runValidators: true
        }
    )

    if (!driver) {
        throw createError("Driver not found", 404)
    }

    return driver
}


// ==================== UPDATE DRIVER LICENSE ====================

const updateDriverLicenseService = async (
    companyId, id, data
) => {

    validateDriverId(id)

    validateFields(data, [
        "licenseNumber",
        "licenseExpiry"
    ])

    const updates = {}

    const driver = await Driver.findOne({
        _id: id,
        companyId: companyId
    })

    if (!driver) {
        throw createError("Driver not found", 404)
    }

    if (data.licenseNumber !== undefined) {

        const normalizedLicense =
            normalizeLicenseNumber(data.licenseNumber)

        const existingLicense = await Driver.findOne({
            companyId: companyId,
            licenseNumber: normalizedLicense,
            _id: { $ne: id }
        })

        if (existingLicense) {
            throw createError(
                "License number already registered",
                409
            )
        }

        updates.licenseNumber = normalizedLicense
    }

    if (data.licenseExpiry !== undefined) {

        updates.licenseExpiry =
            validateLicenseExpiry(data.licenseExpiry)
    }

    const updatedDriver = await Driver.findOneAndUpdate(
        {
            _id: id,
            companyId: companyId
        },
        {
            $set: updates
        },
        {
            returnDocument: "after",
            runValidators: true
        }
    )

    if (!updatedDriver) {
        throw createError("Driver not found", 404)
    }

    return {
        driver: updatedDriver,
        licenseStatus: getLicenseStatus(
            updatedDriver.licenseExpiry
        )
    }
}


// ==================== GET DRIVER LICENSE ====================

const getDriverLicenseService = async (companyId, id) => {

    const driver = await getDriverByIdService(
        companyId,
        id
    )

    return {
        driverId: driver._id,
        licenseNumber: driver.licenseNumber,
        licenseExpiry: driver.licenseExpiry,
        licenseCategories: driver.licenseCategories,
        licenseStatus: getLicenseStatus(
            driver.licenseExpiry
        )
    }
}


// ==================== UPDATE DRIVER AVAILABILITY ====================

const updateDriverAvailabilityService = async (
    companyId, id, data, ownerUserId = null
) => {

    validateDriverId(id)

    validateFields(data, [
        "availabilityStatus"
    ])

    const { availabilityStatus } = data

    const allowedStatuses = [
        "available",
        "off_duty",
        "unavailable"
    ]

    if (!allowedStatuses.includes(availabilityStatus)) {
        throw createError(
            "Invalid availability status",
            400
        )
    }

    const session = await mongoose.startSession()

    try {
        return await session.withTransaction(async () => {
            const filter = { _id: id, companyId }
            if (ownerUserId !== null) filter.userId = ownerUserId

            const driver = await Driver.findOne(filter).session(session)
            if (!driver) throw createError("Driver not found", 404)

            const user = await User.findOne({
                _id: driver.userId, companyId, role: "driver"
            }).session(session)
            if (!user) throw createError("Driver not found", 404)

            const activeTrip = await Trip.exists({
                companyId, driverId: driver._id,
                $or: [
                    { isActive: true },
                    { status: { $in: ["assigned", "in_progress"] } }
                ]
            }).session(session)

            if (activeTrip || !allowedStatuses.includes(driver.availabilityStatus)) {
                throw createError("Cannot change availability during an active assignment", 409)
            }

            if (availabilityStatus === "available") {
                if (!user.isActive) {
                    throw createError("Driver account is deactivated", 403)
                }
                if (!getLicenseStatus(driver.licenseExpiry).isValid) {
                    throw createError("Driver license has expired", 400)
                }
                filter.licenseExpiry = { $gte: new Date(getToday()) }
            }

            filter.availabilityStatus = driver.availabilityStatus

            const updatedDriver = await Driver.findOneAndUpdate(
                filter,
                { $set: { availabilityStatus }, $inc: { __v: 1 } },
                { session, returnDocument: "after", runValidators: true }
            )

            if (!updatedDriver) {
                throw createError("Driver availability or eligibility has changed", 409)
            }
            return updatedDriver
        }, {
            readConcern: { level: "snapshot" },
            writeConcern: { w: "majority" },
            readPreference: "primary"
        })
    } finally {
        await session.endSession()
    }
}


// ==================== GET OWN DRIVER PROFILE ====================

const getOwnDriverProfileService = async (
    companyId, userId
) => {

    const driver = await Driver.findOne({
        companyId: companyId,
        userId: userId
    })
    .populate({
        path: "userId",
        select: "_id name email phone role isActive",
        match: {
            companyId: companyId,
            role: "driver"
        }
    })

    if (!driver || !driver.userId) {
        throw createError(
            "Driver profile not found",
            404
        )
    }

    if (!driver.userId.isActive) {
        throw createError(
            "Driver account is deactivated",
            403
        )
    }

    return {
        driver: driver,
        licenseStatus: getLicenseStatus(
            driver.licenseExpiry
        )
    }
}


// ==================== UPDATE OWN AVAILABILITY ====================

const updateOwnDriverAvailabilityService = async (
    companyId, userId, data
) => {

    const result = await getOwnDriverProfileService(
        companyId,
        userId
    )

    const driver = await updateDriverAvailabilityService(
        companyId,
        result.driver._id,
        data,
        userId
    )

    return driver
}


// ==================== EXPORTS ====================

module.exports = {
    createDriverService,
    getAllDriversService,
    getDriverByIdService,
    updateDriverService,
    updateDriverLicenseService,
    getDriverLicenseService,
    updateDriverAvailabilityService,
    getOwnDriverProfileService,
    updateOwnDriverAvailabilityService
}
