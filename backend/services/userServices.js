
const User = require("../models/userModel")
const bcrypt = require("bcrypt")
const createError = require("../utils/createError")
const mongoose = require("mongoose")


const createUserService = async (companyId, data) => {

    const allowedFields = [
        "name",
        "email",
        "password",
        "phone",
        "role"
    ]

    const allowedRoles = [
        "dispatcher",
        "driver",
        "customer"
    ]

    if (
        !data ||
        typeof data !== "object" ||
        Array.isArray(data)
    ) {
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

    const { name, email, password, phone, role } = data

    // Required fields and type validation

    for (const field of allowedFields) {

        if (
            typeof data[field] !== "string" ||
            !data[field].trim()
        ) {
            throw createError(
                field + " is required and must be a string",
                400
            )
        }
    }

    // Role validation

    if (!allowedRoles.includes(role)) {
        throw createError("Invalid or restricted role", 400)
    }

    // Email validation

    const normalizedEmail = email.trim().toLowerCase()

    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

    if (!emailRegex.test(normalizedEmail)) {
        throw createError("Invalid email address", 400)
    }

    // Password validation

    if (password.length < 8) {
        throw createError(
            "Password must contain at least 8 characters",
            400
        )
    }

    if (Buffer.byteLength(password, "utf8") > 72) {
        throw createError("Password is too long", 400)
    }

    // Check existing email

    const existingUser = await User.findOne({
        email: normalizedEmail
    })

    if (existingUser) {
        throw createError("Email already registered", 409)
    }

    // Hash password

    const hashedPassword = await bcrypt.hash(password, 12)

    // Create user

    const user = await User.create({
        name: name.trim(),
        email: normalizedEmail,
        password: hashedPassword,
        phone: phone.trim(),
        role: role,
        companyId: companyId,
        isActive: true
    })

    // Return safe user details

    return {
        _id: user._id,
        name: user.name,
        email: user.email,
        phone: user.phone,
        role: user.role,
        companyId: user.companyId,
        isActive: user.isActive,
        createdAt: user.createdAt,
        updatedAt: user.updatedAt
    }
}

const getAllUsersService = async (companyId, query = {}) => {

    const {
        search = "",
        role,
        isActive,
        page = "1",
        limit = "10",
        sort = "newest"
    } = query


    // Validate pagination

    if (
        typeof page !== "string" ||
        !/^[1-9]\d*$/.test(page) ||
        typeof limit !== "string" ||
        !/^[1-9]\d*$/.test(limit)
    ) {
        throw createError("Invalid page or limit", 400)
    }

    const pageNumber = Number(page)
    const limitNumber = Number(limit)

    if (
        !Number.isSafeInteger(pageNumber) ||
        !Number.isSafeInteger(limitNumber) ||
        pageNumber > 10000 ||
        limitNumber > 100
    ) {
        throw createError(
            "Page or limit exceeds maximum",
            400
        )
    }


    // Allowed user roles

    const allowedRoles = [
        "dispatcher",
        "driver",
        "customer"
    ]


    // Base filter with tenant isolation

    const filter = {
        companyId: companyId,
        role: {
            $in: allowedRoles
        }
    }


    // Search

    if (
        typeof search !== "string" ||
        search.length > 100
    ) {
        throw createError("Invalid search value", 400)
    }

    const searchValue = search.trim()

    if (searchValue) {

        const escapedSearch = searchValue.replace(
            /[.*+?^${}()|[\]\\]/g,
            "\\$&"
        )

        const regex = new RegExp(escapedSearch, "i")

        filter.$or = [
            { name: regex },
            { email: regex },
            { phone: regex }
        ]
    }


    // Filter by role

    if (role !== undefined) {

        if (
            typeof role !== "string" ||
            !allowedRoles.includes(role)
        ) {
            throw createError("Invalid role filter", 400)
        }

        filter.role = role
    }


    // Filter by account status

    if (isActive !== undefined) {

        if (
            isActive !== "true" &&
            isActive !== "false"
        ) {
            throw createError(
                "Invalid account status",
                400
            )
        }

        filter.isActive = isActive === "true"
    }


    // Sorting options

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
            name: 1,
            _id: 1
        },
        name_desc: {
            name: -1,
            _id: -1
        }
    }

    if (
        typeof sort !== "string" ||
        !Object.hasOwn(sortOptions, sort)
    ) {
        throw createError("Invalid sort option", 400)
    }


    // Pagination calculation

    const skip = (pageNumber - 1) * limitNumber


    // Count matching users

    const totalUsers = await User.countDocuments(filter)


    // Retrieve matching users

    const users = await User.find(filter)
        .select(
            "_id name email phone role companyId isActive createdAt updatedAt"
        )
        .sort(sortOptions[sort])
        .skip(skip)
        .limit(limitNumber)


    // Calculate total pages

    const totalPages = Math.ceil(
        totalUsers / limitNumber
    )


    return {
        users,
        pagination: {
            currentPage: pageNumber,
            limit: limitNumber,
            totalUsers,
            totalPages,
            hasNextPage: pageNumber < totalPages,
            hasPreviousPage: pageNumber > 1
        }
    }
}


const getUserByIdService = async (companyId, id) => {

    if (!mongoose.isObjectIdOrHexString(id)) {
        throw createError("Invalid user ID", 400)
    }

    const user = await User.findOne({
        _id: id,
        companyId: companyId,
        role: {
            $in: ["dispatcher", "driver", "customer"]
        }
    })
    .select(
        "_id name email phone role companyId isActive createdAt updatedAt"
    )

    if (!user) {
        throw createError("User not found", 404)
    }

    return user
}

const updateUserService = async (companyId, id, data) => {

    // Validate user ID

    if (!mongoose.isObjectIdOrHexString(id)) {
        throw createError("Invalid user ID", 400)
    }

    // Validate request body

    if (
        !data ||
        typeof data !== "object" ||
        Array.isArray(data)
    ) {
        throw createError("Invalid request body", 400)
    }

    const allowedFields = ["name", "phone"]

    const fields = Object.keys(data)

    if (fields.length === 0) {
        throw createError("No fields provided", 400)
    }

    // Reject restricted fields

    const invalidFields = fields.filter(
        field => !allowedFields.includes(field)
    )

    if (invalidFields.length > 0) {
        throw createError(
            "Cannot update fields: " + invalidFields.join(", "),
            400
        )
    }

    const updates = {}

    // Validate field values

    for (const field of fields) {

        if (typeof data[field] !== "string") {
            throw createError(
                field + " must be a string",
                400
            )
        }

        const value = data[field].trim()

        if (!value) {
            throw createError(
                field + " cannot be empty",
                400
            )
        }

        updates[field] = value
    }

    // Update user with tenant isolation

    const user = await User.findOneAndUpdate(
        {
            _id: id,
            companyId: companyId,
            role: {
                $in: ["dispatcher", "driver", "customer"]
            }
        },
        {
            $set: updates
        },
        {
            returnDocument: "after",
            runValidators: true
        }
    )
    .select(
        "_id name email phone role companyId isActive createdAt updatedAt"
    )

    if (!user) {
        throw createError("User not found", 404)
    }

    return user
}


const updateUserRoleService = async (companyId, id, data) => {

    // Validate user ID

    if (!mongoose.isObjectIdOrHexString(id)) {
        throw createError("Invalid user ID", 400)
    }

    // Validate request body

    if (
        !data ||
        typeof data !== "object" ||
        Array.isArray(data)
    ) {
        throw createError("Invalid request body", 400)
    }

    const fields = Object.keys(data)

    // Allow only the role field

    if (fields.length !== 1 || fields[0] !== "role") {
        throw createError(
            "Only the role field is allowed",
            400
        )
    }

    const { role } = data

    const allowedRoles = [
        "dispatcher",
        "driver",
        "customer"
    ]

    // Prevent privilege escalation

    if (
        typeof role !== "string" ||
        !allowedRoles.includes(role)
    ) {
        throw createError(
            "Invalid or restricted role",
            400
        )
    }

    // Update role with tenant isolation

    const user = await User.findOneAndUpdate(
        {
            _id: id,
            companyId: companyId,
            role: {
                $in: allowedRoles
            }
        },
        {
            $set: {
                role: role
            }
        },
        {
            returnDocument: "after",
            runValidators: true
        }
    )
    .select(
        "_id name email phone role companyId isActive createdAt updatedAt"
    )

    if (!user) {
        throw createError("User not found", 404)
    }

    return user
}



const updateUserStatusService = async (companyId, id, isActive) => {

    // Validate user ID

    if (!mongoose.isObjectIdOrHexString(id)) {
        throw createError("Invalid user ID", 400)
    }

    // Validate account status

    if (typeof isActive !== "boolean") {
        throw createError("Invalid account status", 400)
    }

    // Update status with tenant isolation

    const user = await User.findOneAndUpdate(
        {
            _id: id,
            companyId: companyId,
            role: {
                $in: ["dispatcher", "driver", "customer"]
            }
        },
        {
            $set: {
                isActive: isActive
            }
        },
        {
            returnDocument: "after",
            runValidators: true
        }
    )
    .select(
        "_id name email phone role companyId isActive createdAt updatedAt"
    )

    if (!user) {
        throw createError("User not found", 404)
    }

    return user
}


module.exports = {
    createUserService,getAllUsersService,getUserByIdService,updateUserService,updateUserRoleService,updateUserStatusService

}
