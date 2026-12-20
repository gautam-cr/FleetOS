const {
    getAllCompaniesService,getOwnCompanyService
} = require("../services/companyServices")

const getAllCompanies = async (req, res) => {

    const companies = await getAllCompaniesService()

    res.status(200).json({
        success: true,
        count: companies.length,
        companies: companies
    })
}
const getOwnCompany = async (req, res) => {

    const company = await getOwnCompanyService(
        req.companyId
    )

    res.status(200).json({
        success: true,
        company: company
    })
}

module.exports = { getAllCompanies,getOwnCompany }