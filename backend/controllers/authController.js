const Company=require("../models/companyModel")
const User=require("../models/userModel")
const bcrypt=require("bcrypt")
const RefreshToken=require("../models/refreshTokenModel")
const jwt=require("jsonwebtoken")
const {generateAccessToken,generateRefreshToken,hashToken}=require("../utils/generateToken")
const{  registerCompanyService,loginService}=require("../services/authServices")

//registration


const registerCompany=async(req,res)=>{
    const result=await registerCompanyService(req.body)

    res.status(201).json({
        success:true,
        message:"company registered successfuly",
        company:result.company,
        admin:result.admin
    })

}
//login  

const login = async (req, res) => {
 const result=await loginService(req.body)
 
}
//get current user
const getCurrentUser = async (req, res) => {

    const user = await User.findById(req.user.userId)
        .select("-password")

    if (!user) {
        const error = new Error("User not found")
        error.statusCode = 404
        throw error
    }

    if (!user.isActive) {
        const error = new Error("Account is deactivated")
        error.statusCode = 403
        throw error
    }

    res.status(200).json({
        success: true,
        user: user
    })
}


//referesh token genration
const refresh = async (req, res) => {

    const refreshToken = req.cookies.refreshToken

    if (!refreshToken) {
        const error = new Error("Refresh token is missing")
        error.statusCode = 401
        throw error
    }

    const decoded = await new Promise((resolve, reject) => {

        jwt.verify(
            refreshToken,
            process.env.REFRESH_TOKEN_SECRET,
            { algorithms: ["HS256"] },
            (err, decoded) => {

                if (err) {
                    const error = new Error("Invalid or expired refresh token")
                    error.statusCode = 401
                    return reject(error)
                }

                resolve(decoded)
            }
        )
    })

    const storedToken = await RefreshToken.findOne({
        token: hashToken(refreshToken),
        userId: decoded.userId,
        isRevoked: false,
        expiresAt: { $gt: new Date() }
    })

    if (!storedToken) {
        const error = new Error("Refresh token is invalid or revoked")
        error.statusCode = 401
        throw error
    }

    const user = await User.findById(decoded.userId)

    if (!user || !user.isActive) {
        const error = new Error("Account is inactive")
        error.statusCode = 403
        throw error
    }

    if (user.role !== "super_admin") {

        const company = await Company.findById(user.companyId)

        if (!company || !company.isActive) {
            const error = new Error("Company is inactive")
            error.statusCode = 403
            throw error
        }
    }

    const revokedToken = await RefreshToken.findOneAndUpdate(
        {
            _id: storedToken._id,
            isRevoked: false,
            expiresAt: { $gt: new Date() }
        },
        {
            isRevoked: true
        }
    )

    if (!revokedToken) {
        const error = new Error("Refresh token already used")
        error.statusCode = 401
        throw error
    }

    const newAccessToken = generateAccessToken(user)
    const newRefreshToken = generateRefreshToken(user)

    const newDecoded = jwt.decode(newRefreshToken)
    const expiresAt = new Date(newDecoded.exp * 1000)

    await RefreshToken.create({
        userId: user._id,
        token: hashToken(newRefreshToken),
        expiresAt: expiresAt
    })

    res.cookie("refreshToken", newRefreshToken, {
        httpOnly: true,
        secure: process.env.NODE_ENV === "production",
        sameSite: "strict",
        expires: expiresAt
    })

    res.status(200).json({
        success: true,
        message: "Token refreshed successfully",
        accessToken: newAccessToken
    })
}  
//logout

const logout = async (req, res) => {

    const refreshToken = req.cookies.refreshToken

    if (refreshToken) {

        await RefreshToken.findOneAndUpdate(
            {
                token: hashToken(refreshToken),
                isRevoked: false
            },
            {
                isRevoked: true
            }
        )
    }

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





module.exports={registerCompany,login,getCurrentUser,refresh,logout}