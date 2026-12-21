const express = require("express")
const router = express.Router()

const validate = require("../middleware/validateToken")
const verifyAccount = require("../middleware/verifyAccount")
const authorizeRoles = require("../middleware/authorizeRoles")
const tenantIsolation = require("../middleware/tenantIsolation")

const {
    getAllCompanies,
    getOwnCompany,
    getCompanyById,
    updateCompany,
    activateCompany,
    deactivateCompany
} = require("../controllers/companyController")

router.get(
    "/",
    validate,
    verifyAccount,
    authorizeRoles("super_admin"),
    getAllCompanies
)

router.get(
    "/me",
    validate,
    verifyAccount,
    authorizeRoles("company_admin"),
    tenantIsolation,
    getOwnCompany
)

router.patch(
    "/me",
    validate,
    verifyAccount,
    authorizeRoles("company_admin"),
    tenantIsolation,
    updateCompany
)

router.get(
    "/:id",
    validate,
    verifyAccount,
    authorizeRoles("super_admin"),
    getCompanyById
)

router.patch(
    "/:id/activate",
    validate,
    verifyAccount,
    authorizeRoles("super_admin"),
    activateCompany
)

router.patch(
    "/:id/deactivate",
    validate,
    verifyAccount,
    authorizeRoles("super_admin"),
    deactivateCompany
)

module.exports = router