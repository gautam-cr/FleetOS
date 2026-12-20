const express = require("express")
const router = express.Router()

const validate = require("../middleware/validateToken")
const verifyAccount = require("../middleware/verifyAccount")

const {
    registerCompany,
    login,
    getCurrentUser,
    refresh,
    logout
} = require("../controllers/authController")

router.post("/register-company", registerCompany)

router.post("/login", login)

router.get("/me", validate, verifyAccount, getCurrentUser)

router.post("/refresh", refresh)

router.post("/logout", logout)

module.exports = router