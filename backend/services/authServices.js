const Company=require("../models/companyModel")
const User=require("../models/userModel")
const RefreshToken=require("../models/refreshTokenModel")
const bcrypt=require("bcrypt")
const jwt=require("jsonwebtoken")
const createError=require("../utils/createError")

const {
    generateAccessToken,
    generateRefreshToken,
    hashToken

}=require("../utils/generateToken")





const registerCompanyService = async (data) => {

    const {
        companyName,
        companyEmail,
        companyPhone,
        address,
        city,
        state,
        gstNumber,
        adminName,
        adminEmail,
        adminPhone,
        password
    } = data

    if (!companyName || !companyEmail || !companyPhone ||
        !address || !city || !adminName || !adminEmail ||
        !adminPhone || !password) {

        throw createError("Please fill all required fields", 400)
    }

    if (typeof password !== "string" ||
        password.length < 8 ||
        Buffer.byteLength(password, "utf8") > 72) {

        throw createError("Invalid password length", 400)
    }

    const existingCompany = await Company.findOne({
        email: companyEmail
    })

    if (existingCompany) {
        throw createError("Company already registered", 409)
    }

    const existingUser = await User.findOne({
        email: adminEmail
    })

    if (existingUser) {
        throw createError("Admin email already registered", 409)
    }

    const hashedPassword = await bcrypt.hash(password, 12)

    const company = await Company.create({
        name: companyName,
        email: companyEmail,
        phone: companyPhone,
        address,
        city,
        state,
        gstNumber
    })

    const admin = await User.create({
        name: adminName,
        email: adminEmail,
        phone: adminPhone,
        password: hashedPassword,
        role: "company_admin",
        companyId: company._id
    }).catch(async (error) => {
        await Company.findByIdAndDelete(company._id)
        throw error
    })

    return {
        company: company,
        admin: {
            id: admin._id,
            name: admin.name,
            email: admin.email,
            role: admin.role,
            companyId: admin.companyId
        }
    }
}
const loginService = async (data) => {

    const { email, password } = data

    if (!email || !password) {
        throw createError("Please enter email and password", 400)
    }

    if (typeof email !== "string" || typeof password !== "string") {
        throw createError("Invalid email or password format", 400)
    }

    const user = await User.findOne({
        email: email.trim().toLowerCase()
    }).select("+password")

    if (!user || !(await bcrypt.compare(password, user.password))) {
        throw createError("Invalid email or password", 401)
    }

    if (!user.isActive) {
        throw createError("Your account is deactivated", 403)
    }

    if (user.role !== "super_admin") {

        const company = await Company.findById(user.companyId)

        if (!company || !company.isActive) {
            throw createError("Company is inactive", 403)
        }
    }

    const accessToken = generateAccessToken(user)
    const refreshToken = generateRefreshToken(user)

    const decoded = jwt.decode(refreshToken)
    const expiresAt = new Date(decoded.exp * 1000)

    await RefreshToken.create({
        userId: user._id,
        token: hashToken(refreshToken),
        expiresAt: expiresAt
    })

    return {
        accessToken: accessToken,
        refreshToken: refreshToken,
        expiresAt: expiresAt,
        user: {
            id: user._id,
            name: user.name,
            email: user.email,
            role: user.role,
            companyId: user.companyId
        }
    }
}
const getCurrentUserService = async (userId) => {

    const user = await User.findById(userId)
        .select("-password")

    if (!user) {
        throw createError("User not found", 404)
    }

    if (!user.isActive) {
        throw createError("Account is deactivated", 403)
    }

    return user
}
const refreshService = async (refreshToken) => {

    if (!refreshToken) {
        throw createError("Refresh token is missing", 401)
    }

    const decoded = await new Promise((resolve, reject) => {

        jwt.verify(
            refreshToken,
            process.env.REFRESH_TOKEN_SECRET,
            { algorithms: ["HS256"] },
            (err, decoded) => {

                if (err) {
                    return reject(
                        createError("Invalid or expired refresh token", 401)
                    )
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
        throw createError("Refresh token is invalid or revoked", 401)
    }

    const user = await User.findById(decoded.userId)

    if (!user || !user.isActive) {
        throw createError("Account is inactive", 403)
    }

    if (user.role !== "super_admin") {

        const company = await Company.findById(user.companyId)

        if (!company || !company.isActive) {
            throw createError("Company is inactive", 403)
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
        throw createError("Refresh token already used", 401)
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

    return {
        accessToken: newAccessToken,
        refreshToken: newRefreshToken,
        expiresAt: expiresAt
    }
}

const logoutService = async (refreshToken) => {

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
}




module.exports = {
    registerCompanyService,loginService,getCurrentUserService,refreshService,logoutService
}

