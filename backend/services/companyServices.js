const Company = require("../models/companyModel")
const createError=require("../utils/createError")

const getAllCompaniesService = async () => {

    const companies = await Company.find()
        .sort({ createdAt: -1 })

    return companies
}
const getOwnCompanyService = async (companyId) => {

    const company = await Company.findById(companyId)

    if (!company) {
        throw createError("Company not found", 404)
    }

    return company
}
module.exports = { getAllCompaniesService,getOwnCompanyService }