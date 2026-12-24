
const express = require("express")
const router = express.Router()

const validate = require("../middleware/validateToken")
const verifyAccount = require("../middleware/verifyAccount")
const authorizeRoles = require("../middleware/authorizeRoles")
const tenantIsolation = require("../middleware/tenantIsolation")

const {
    createUser,
    getAllUsers,
    getUserById,
    updateUser,
    updateUserRole,
    activateUser,
    deactivateUser
} = require("../controllers/userController")


// Create User

router.post(
    "/",
    validate,
    verifyAccount,
    authorizeRoles("company_admin"),
    tenantIsolation,
    createUser
)


// Get All Company Users

router.get(
    "/",
    validate,
    verifyAccount,
    authorizeRoles("company_admin"),
    tenantIsolation,
    getAllUsers
)


// Get User By ID

router.get(
    "/:id",
    validate,
    verifyAccount,
    authorizeRoles("company_admin"),
    tenantIsolation,
    getUserById
)


// Update User

router.patch(
    "/:id",
    validate,
    verifyAccount,
    authorizeRoles("company_admin"),
    tenantIsolation,
    updateUser
)


// Update User Role

router.patch(
    "/:id/role",
    validate,
    verifyAccount,
    authorizeRoles("company_admin"),
    tenantIsolation,
    updateUserRole
)


// Activate User

router.patch(
    "/:id/activate",
    validate,
    verifyAccount,
    authorizeRoles("company_admin"),
    tenantIsolation,
    activateUser
)


// Deactivate User

router.patch(
    "/:id/deactivate",
    validate,
    verifyAccount,
    authorizeRoles("company_admin"),
    tenantIsolation,
    deactivateUser
)


module.exports = router
