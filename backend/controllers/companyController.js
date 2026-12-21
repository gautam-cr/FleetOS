const {
    getAllCompaniesService,getOwnCompanyService,getCompanyByIdService,updateCompanyService,updateCompanyStatusService
} = require("../services/companyServices")

const getAllCompanies = async (req, res) => {

    const result = await getAllCompaniesService(req.query)

    res.status(200).json({
        success: true,
        count: result.companies.length,
        pagination: result.pagination,
        companies: result.companies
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
const getCompanyById = async (req, res) => {

    const company = await getCompanyByIdService(
        req.params.id
    )

    res.status(200).json({
        success: true,
        company: company
    })
}
const updateCompany = async (req, res) => {

    const company = await updateCompanyService(
        req.companyId,
        req.body
    )

    res.status(200).json({
        success: true,
        message: "Company updated successfully",
        company: company
    })
}
const activateCompany = async (req, res) => {

    const company = await updateCompanyStatusService(
        req.params.id,
        true
    )

    res.status(200).json({
        success: true,
        message: "Company activated successfully",
        company: company
    })
}
const deactivateCompany = async (req, res) => {

    const company = await updateCompanyStatusService(
        req.params.id,
        false
    )

    res.status(200).json({
        success: true,
        message: "Company deactivated successfully",
        company: company
    })
}

module.exports = { getAllCompanies,getOwnCompany,getCompanyById,updateCompany,activateCompany,deactivateCompany }