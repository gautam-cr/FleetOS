const {

    registerCompanyService,

    loginService,

    getCurrentUserService,

    refreshService,

    logoutService

} = require("../services/authServices")

const {

    attachIssuedActor,

    resolveLogoutActor

} = require("../services/auditLogServices")

// ==================== COOKIE CONFIGURATION ====================

const getCookieOptions = () => ({

    httpOnly: true,

    secure: process.env.NODE_ENV === "production",

    sameSite: "strict",

    path: "/api/auth"

})

const setRefreshCookie = (res, result) => {

    res.clearCookie("refreshToken", {

        ...getCookieOptions(),

        path: "/"

    })

    res.cookie(

        "refreshToken",

        result.refreshToken,

        {

            ...getCookieOptions(),

            expires: result.expiresAt

        }
    )
}

const clearRefreshCookies = res => {

    res.clearCookie(

        "refreshToken",

        getCookieOptions()

    )

    res.clearCookie("refreshToken", {

        ...getCookieOptions(),

        path: "/"

    })
}

// ==================== COMPANY REGISTRATION ====================

const registerCompany = async (req, res) => {

    const result = await registerCompanyService(req.body)

    res.status(201).json({

        success: true,

        message: "Company registered successfully",

        company: result.company,

        admin: result.admin

    })
}

// ==================== LOGIN ====================

const login = async (req, res) => {

    const result = await loginService(req.body)

    attachIssuedActor(

        req,

        result.accessToken

    )

    setRefreshCookie(res, result)

    res.status(200).json({

        success: true,

        message: "Login successful",

        accessToken: result.accessToken,

        user: result.user

    })
}

// ==================== CURRENT USER ====================

const getCurrentUser = async (req, res) => {

    const user = await getCurrentUserService(

        req.user.userId

    )

    res.status(200).json({

        success: true,

        user

    })
}

// ==================== REFRESH TOKEN ====================

const refresh = async (req, res) => {

    const result = await refreshService(

        req.cookies?.refreshToken

    )

    attachIssuedActor(

        req,

        result.accessToken

    )

    setRefreshCookie(res, result)

    res.status(200).json({

        success: true,

        message: "Token refreshed successfully",

        accessToken: result.accessToken

    })
}

// ==================== LOGOUT ====================

const logout = async (req, res) => {

    const refreshToken = req.cookies?.refreshToken

    const actor = await resolveLogoutActor(refreshToken)

    await logoutService(refreshToken)

    if (actor) {

        req.auditActor = actor
    }

    clearRefreshCookies(res)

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