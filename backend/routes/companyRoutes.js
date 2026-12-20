const express = require("express")
const router = express.Router()

const validate = require("../middleware/validateToken")
const verifyAccount = require("../middleware/verifyAccount")
const authorizeRoles = require("../middleware/authorizeRoles")
const tenantIsolation = require("../middleware/tenantIsolation")

const {
    getAllCompanies,
    getOwnCompany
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

module.exports = router