const mongoose = require("mongoose")

const bcrypt = require("bcrypt")

const crypto = require("node:crypto")

const Company = require("../models/companyModel")

const User = require("../models/userModel")

const RefreshToken = require("../models/refreshTokenModel")

const createError = require("../utils/createError")

const {

    generateAccessToken,

    generateRefreshToken,

    verifyRefreshToken,

    hashToken

} = require("../utils/generateToken")

const TRANSACTION_OPTIONS = {

    readConcern: { level: "snapshot" },

    writeConcern: { w: "majority" },

    readPreference: "primary"

}

// Dummy hash prevents skipping bcrypt comparison
// when an email does not exist.

const dummyPasswordHash = bcrypt.hashSync(

    crypto.randomBytes(32).toString("hex"),

    12

)

// ==================== VALIDATE BODY ====================

const validateBody = (data, allowedFields) => {

    if (

        !data ||

        typeof data !== "object" ||

        Array.isArray(data)

    ) {

        throw createError(
            "Invalid request body",
            400
        )
    }

    if (

        Object.keys(data).some(

            field => !allowedFields.includes(field)

        )

    ) {

        throw createError(
            "Unsupported request fields",
            400
        )
    }
}

// ==================== VALIDATE TEXT ====================

const requiredText = (value, field, maxLength) => {

    if (

        typeof value !== "string" ||

        !value.trim() ||

        value.trim().length > maxLength

    ) {

        throw createError(

            `Invalid or missing ${field}`,

            400

        )
    }

    return value.trim()
}

const optionalText = (value, field, maxLength) => {

    if (value == null || value === "") {

        return undefined
    }

    return requiredText(value, field, maxLength)
}

// ==================== VALIDATE EMAIL ====================

const normalizeEmail = value => {

    const email = requiredText(

        value,

        "email",

        254

    ).toLowerCase()

    const emailPattern =
        /^[^\s@\x00-\x1F\x7F]+@[^\s@\x00-\x1F\x7F]+\.[^\s@\x00-\x1F\x7F]+$/

    if (!emailPattern.test(email)) {

        throw createError(
            "Invalid email address",
            400
        )
    }

    return email
}

// ==================== VALIDATE PASSWORD ====================

const validatePassword = (

    password,

    registration = false

) => {

    if (

        typeof password !== "string" ||

        !password.length ||

        Buffer.byteLength(password, "utf8") > 72

    ) {

        throw createError(
            "Invalid password length or format",
            400
        )
    }

    if (

        registration &&

        (
            password.length < 8 ||
            !password.trim()
        )

    ) {

        throw createError(

            "Password must contain at least 8 characters",

            400

        )
    }

    // Never trim or lowercase passwords.

    return password
}

// ==================== VERIFY ACTIVE ACCOUNT ====================

const verifyActiveUser = async (

    user,

    session = null

) => {

    if (!user || !user.isActive) {

        throw createError(
            "Account is inactive",
            403
        )
    }

    if (user.role === "super_admin") {

        if (user.companyId != null) {

            throw createError(
                "Invalid platform administrator account",
                403
            )
        }

    } else {

        const company = await Company.findOne({

            _id: user.companyId,

            isActive: true

        }).session(session)

        if (!company) {

            throw createError(
                "Company is inactive",
                403
            )
        }
    }
}

// ==================== CREATE AUTH SESSION ====================

const createAuthSession = async (

    user,

    session = null

) => {

    const accessToken = generateAccessToken(user)

    const refreshToken = generateRefreshToken(user)

    const decoded = verifyRefreshToken(refreshToken)

    const expiresAt = new Date(decoded.exp * 1000)

    await RefreshToken.create([{

        userId: user._id,

        token: hashToken(refreshToken),

        expiresAt,

        isRevoked: false

    }], session ? { session } : {})

    return {

        accessToken,

        refreshToken,

        expiresAt

    }
}

// ==================== REGISTER COMPANY ====================

const registerCompanyService = async data => {

    validateBody(data, [

        "companyName",

        "companyEmail",

        "companyPhone",

        "address",

        "city",

        "state",

        "gstNumber",

        "adminName",

        "adminEmail",

        "adminPhone",

        "password"

    ])

    const companyData = {

        name: requiredText(
            data.companyName, "company name", 120
        ),

        email: normalizeEmail(data.companyEmail),

        phone: requiredText(
            data.companyPhone, "company phone", 30
        ),

        address: requiredText(
            data.address, "address", 500
        ),

        city: requiredText(
            data.city, "city", 100
        ),

        state: optionalText(
            data.state, "state", 100
        ),

        gstNumber: optionalText(
            data.gstNumber, "GST number", 32
        )

    }

    const adminData = {

        name: requiredText(
            data.adminName, "admin name", 120
        ),

        email: normalizeEmail(data.adminEmail),

        phone: requiredText(
            data.adminPhone, "admin phone", 30
        )

    }

    const password = validatePassword(

        data.password,

        true

    )

    const hashedPassword = await bcrypt.hash(

        password,

        12

    )

    return mongoose.connection.transaction(

        async session => {

            const existingCompany = await Company.findOne({

                email: companyData.email

            }).session(session)

            if (existingCompany) {

                throw createError(
                    "Company already registered",
                    409
                )
            }

            const existingUser = await User.findOne({

                email: adminData.email

            }).session(session)

            if (existingUser) {

                throw createError(
                    "Admin email already registered",
                    409
                )
            }

            const [company] = await Company.create(

                [companyData],

                { session }

            )

            const [admin] = await User.create([{

                ...adminData,

                password: hashedPassword,

                role: "company_admin",

                companyId: company._id,

                isActive: true

            }], { session })

            return {

                company,

                admin: {

                    id: admin._id,

                    name: admin.name,

                    email: admin.email,

                    role: admin.role,

                    companyId: admin.companyId

                }
            }
        },

        TRANSACTION_OPTIONS
    )
}

// ==================== LOGIN ====================

const loginService = async data => {

    validateBody(data, [

        "email",

        "password"

    ])

    const email = normalizeEmail(data.email)

    const password = validatePassword(data.password)

    const user = await User.findOne({

        email

    }).select("+password")

    const passwordMatches = await bcrypt.compare(

        password,

        user?.password || dummyPasswordHash

    )

    if (!user || !passwordMatches) {

        throw createError(

            "Invalid email or password",

            401

        )
    }

    await verifyActiveUser(user)

    const tokens = await createAuthSession(user)

    return {

        ...tokens,

        user: {

            id: user._id,

            name: user.name,

            email: user.email,

            role: user.role,

            companyId: user.companyId

        }
    }
}

// ==================== GET CURRENT USER ====================

const getCurrentUserService = async userId => {

    const user = await User.findById(

        userId

    ).select("-password")

    if (!user) {

        throw createError(
            "User not found",
            404
        )
    }

    await verifyActiveUser(user)

    return user
}

// ==================== REFRESH TOKEN ROTATION ====================

const refreshService = async refreshToken => {

    if (!refreshToken) {

        throw createError(
            "Refresh token is missing",
            401
        )
    }

    let decoded

    try {

        decoded = verifyRefreshToken(refreshToken)

    } catch {

        throw createError(

            "Invalid or expired refresh token",

            401

        )
    }

    return mongoose.connection.transaction(

        async session => {

            // Reserve and revoke old token atomically.

            const revokedToken = await RefreshToken.findOneAndUpdate({

                token: hashToken(refreshToken),

                userId: decoded.userId,

                isRevoked: false,

                expiresAt: { $gt: new Date() }

            },

            {

                $set: {

                    isRevoked: true

                }
            },

            {

                session,

                returnDocument: "after"

            })

            if (!revokedToken) {

                throw createError(

                    "Refresh token is invalid, revoked or already used",

                    401

                )
            }

            const user = await User.findById(

                decoded.userId

            ).session(session)

            await verifyActiveUser(user, session)

            // Insert replacement inside the same transaction.

            return createAuthSession(user, session)
        },

        TRANSACTION_OPTIONS
    )
}

// ==================== LOGOUT ====================

const logoutService = async refreshToken => {

    if (

        typeof refreshToken === "string" &&

        refreshToken.length > 0 &&

        refreshToken.length <= 4096

    ) {

        await RefreshToken.updateOne({

            token: hashToken(refreshToken),

            isRevoked: false

        },

        {

            $set: {

                isRevoked: true

            }
        })
    }
}

module.exports = {

    registerCompanyService,

    loginService,

    getCurrentUserService,

    refreshService,

    logoutService

}