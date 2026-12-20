const {
    registerCompanyService,
    loginService,
    getCurrentUserService,
    refreshService,
    logoutService
} = require("../services/authServices")

// Registration
const registerCompany = async (req, res) => {

    const result = await registerCompanyService(req.body)

    res.status(201).json({
        success: true,
        message: "Company registered successfully",
        company: result.company,
        admin: result.admin
    })
}

// Login
const login = async (req, res) => {

    const result = await loginService(req.body)

    res.cookie("refreshToken", result.refreshToken, {
        httpOnly: true,
        secure: process.env.NODE_ENV === "production",
        sameSite: "strict",
        expires: result.expiresAt
    })

    res.status(200).json({
        success: true,
        message: "Login successful",
        accessToken: result.accessToken,
        user: result.user
    })
}

// Get current user
const getCurrentUser = async (req, res) => {

    const user = await getCurrentUserService(req.user.userId)

    res.status(200).json({
        success: true,
        user: user
    })
}

// Refresh token
const refresh = async (req, res) => {

    const result = await refreshService(req.cookies.refreshToken)

    res.cookie("refreshToken", result.refreshToken, {
        httpOnly: true,
        secure: process.env.NODE_ENV === "production",
        sameSite: "strict",
        expires: result.expiresAt
    })

    res.status(200).json({
        success: true,
        message: "Token refreshed successfully",
        accessToken: result.accessToken
    })
}

// Logout
const logout = async (req, res) => {

    await logoutService(req.cookies.refreshToken)

    res.clearCookie("refreshToken", {
        httpOnly: true,
        secure: process.env.NODE_ENV === "production",
        sameSite: "strict"
    })

    res.status(200).json({
        success: true,
        message: "Logout successful"
    })
}

module.exports = {
    registerCompany,
    login,
    getCurrentUser,
    refresh,
    logout
}