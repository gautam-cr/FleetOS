
const Company = require("../models/companyModel")
const createError = require("../utils/createError")
const mongoose = require("mongoose")


// Get All Companies — Search, Filtering and Pagination

const getAllCompaniesService = async (query = {}) => {

    const {
        search = "",
        isActive,
        page = "1",
        limit = "10",
        sort = "newest"
    } = query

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
        pageNumber > 10000 ||
        limitNumber > 100
    ) {
        throw createError("Page or limit exceeds maximum", 400)
    }

    const filter = {}

    // Search

    if (typeof search !== "string" || search.length > 100) {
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
            { phone: regex },
            { city: regex },
            { state: regex },
            { gstNumber: regex }
        ]
    }

    // Status Filtering

    if (isActive !== undefined) {

        if (isActive !== "true" && isActive !== "false") {
            throw createError("Invalid company status", 400)
        }

        filter.isActive = isActive === "true"
    }

    // Sorting

    const sortOptions = {
        newest: { createdAt: -1, _id: -1 },
        oldest: { createdAt: 1, _id: 1 },
        name_asc: { name: 1, _id: 1 },
        name_desc: { name: -1, _id: -1 }
    }

    if (
        typeof sort !== "string" ||
        !Object.hasOwn(sortOptions, sort)
    ) {
        throw createError("Invalid sort option", 400)
    }

    // Pagination

    const skip = (pageNumber - 1) * limitNumber

    const totalCompanies = await Company.countDocuments(filter)

    const companies = await Company.find(filter)
        .sort(sortOptions[sort])
        .skip(skip)
        .limit(limitNumber)

    const totalPages = Math.ceil(
        totalCompanies / limitNumber
    )

    return {
        companies,
        pagination: {
            currentPage: pageNumber,
            limit: limitNumber,
            totalCompanies,
            totalPages,
            hasNextPage: pageNumber < totalPages,
            hasPreviousPage: pageNumber > 1
        }
    }
}


// Get Own Company

const getOwnCompanyService = async (companyId) => {

    const company = await Company.findById(companyId)

    if (!company) {
        throw createError("Company not found", 404)
    }

    return company
}


// Get Company By ID

const getCompanyByIdService = async (id) => {

    if (!mongoose.isObjectIdOrHexString(id)) {
        throw createError("Invalid company ID", 400)
    }

    const company = await Company.findById(id)

    if (!company) {
        throw createError("Company not found", 404)
    }

    return company
}


// Update Company Details

const updateCompanyService = async (companyId, data) => {

    const allowedFields = [
        "name",
        "phone",
        "address",
        "city",
        "state",
        "gstNumber"
    ]

    if (
        !data ||
        typeof data !== "object" ||
        Array.isArray(data)
    ) {
        throw createError("Invalid request body", 400)
    }

    const fields = Object.keys(data)

    if (fields.length === 0) {
        throw createError("No fields provided", 400)
    }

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

    for (const field of fields) {

        if (typeof data[field] !== "string") {
            throw createError(
                field + " must be a string",
                400
            )
        }

        const value = data[field].trim()

        if (!value && field !== "gstNumber") {
            throw createError(
                field + " cannot be empty",
                400
            )
        }

        updates[field] = value
    }

    const company = await Company.findOneAndUpdate(
        {
            _id: companyId,
            isActive: true
        },
        {
            $set: updates
        },
        {
            returnDocument: "after",
            runValidators: true
        }
    )

    if (!company) {
        throw createError(
            "Company not found or inactive",
            403
        )
    }

    return company
}


// Activate and Deactivate Company

const updateCompanyStatusService = async (id, isActive) => {

    if (!mongoose.isObjectIdOrHexString(id)) {
        throw createError("Invalid company ID", 400)
    }

    const company = await Company.findByIdAndUpdate(
        id,
        {
            $set: { isActive: isActive }
        },
        {
            returnDocument: "after",
            runValidators: true
        }
    )

    if (!company) {
        throw createError("Company not found", 404)
    }

    return company
}


// Exports

module.exports = {
    getAllCompaniesService,
    getOwnCompanyService,
    getCompanyByIdService,
    updateCompanyService,
    updateCompanyStatusService
}
