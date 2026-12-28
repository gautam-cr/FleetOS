require("dotenv").config()

const mongoose = require("mongoose")

const jwt = require("jsonwebtoken")

const crypto = require("node:crypto")

const assert = require("node:assert/strict")

const { io } = require("socket.io-client")

const Company = require("../models/companyModel")

const User = require("../models/userModel")

const RefreshToken = require("../models/refreshTokenModel")

const {

    hashToken,

    verifyAccessToken,

    verifyRefreshToken

} = require("../utils/generateToken")

const BASE_URL =
    `http://localhost:${process.env.PORT || 5000}`

const suffix = crypto.randomUUID()

const companyEmail =
    `phase14-company-${suffix}@example.test`

const adminEmail =
    `phase14-admin-${suffix}@example.test`

const password =
    crypto.randomBytes(18).toString("hex")

// ==================== HTTP REQUEST ====================

const request = async (path, options = {}) => {

    const response = await fetch(

        `${BASE_URL}/api/auth${path}`,

        {

            ...options,

            signal: AbortSignal.timeout(30000)

        }
    )

    const body = await response.json()

    return {

        status: response.status,

        headers: response.headers,

        body

    }
}

const post = (path, body = {}, headers = {}) => {

    return request(path, {

        method: "POST",

        headers: {

            "Content-Type": "application/json",

            ...headers

        },

        body: JSON.stringify(body)

    })
}

// ==================== EXTRACT REFRESH COOKIE ====================

const getRefreshCookie = result => {

    const cookies = result.headers.getSetCookie()

    const cookie = cookies.find(value =>

        /^refreshToken=[^;]+;/.test(value)

    )

    assert.ok(cookie, "Refresh token cookie is missing")

    assert.match(cookie, /HttpOnly/i)

    assert.match(cookie, /SameSite=Strict/i)

    assert.match(cookie, /Path=\/api\/auth(?:;|$)/i)

    return cookie.split(";")[0]
}

const getRawToken = cookie => {

    return cookie.slice("refreshToken=".length)
}

// ==================== SOCKET TEST ====================

const testSocket = (token, expectedError = null) => {

    return new Promise((resolve, reject) => {

        const socket = io(BASE_URL, {

            auth: { token },

            transports: ["websocket"],

            autoConnect: false,

            reconnection: false

        })

        const finish = error => {

            clearTimeout(timer)

            socket.disconnect()

            if (error) {

                reject(error)

            } else {

                resolve()
            }
        }

        const timer = setTimeout(

            () => finish(new Error("Socket test timed out")),

            10000

        )

        socket.once("socket:ready", data => {

            try {

                assert.equal(expectedError, null)

                assert.equal(
                    data.user.role,
                    "company_admin"
                )

                finish()

            } catch (error) {

                finish(error)
            }
        })

        socket.once("connect_error", error => {

            try {

                assert.ok(
                    expectedError,
                    "Unexpected socket rejection"
                )

                assert.equal(

                    error.data?.code,

                    expectedError

                )

                finish()

            } catch (error) {

                finish(error)
            }
        })

        socket.connect()
    })
}

// ==================== AUTOMATED TESTS ====================

const run = async () => {

    if (process.env.NODE_ENV === "production") {

        throw new Error(
            "Do not execute authentication fixture tests in production"
        )
    }

    await mongoose.connect(

        process.env.CONNECTION_STRING

    )

    // ==================== TEST 1 ====================

    const registrationData = {

        companyName: `Phase 14 Test ${suffix}`,

        companyEmail: companyEmail.toUpperCase(),

        companyPhone: "9000000000",

        address: "Temporary authentication test",

        city: "Aluva",

        state: "Kerala",

        adminName: "Temporary Auth Tester",

        adminEmail,

        adminPhone: "9000000001",

        password

    }

    const invalidRegistration = await post(

        "/register-company",

        {

            ...registrationData,

            role: "super_admin"

        }
    )

    assert.equal(invalidRegistration.status, 400)

    const registration = await post(

        "/register-company",

        registrationData

    )

    assert.equal(registration.status, 201)

    const companyId = registration.body.company._id

    const adminId = registration.body.admin.id

    const company = await Company.findById(companyId)

    const admin = await User.findById(

        adminId

    ).select("+password")

    assert.equal(company.email, companyEmail)

    assert.equal(String(admin.companyId), companyId)

    assert.equal(admin.role, "company_admin")

    assert.notEqual(admin.password, password)

    assert.equal(registration.body.admin.password, undefined)

    const duplicate = await post(

        "/register-company",

        registrationData

    )

    assert.equal(duplicate.status, 409)

    console.log(

        "[PASS] Registration validation, transactional creation and password protection"

    )

    // ==================== TEST 2 ====================

    const malformedLogin = await post("/login", {

        email: { $ne: null },

        password

    })

    assert.equal(malformedLogin.status, 400)

    const wrongPassword = await post("/login", {

        email: adminEmail,

        password: "wrong-password"

    })

    const unknownAccount = await post("/login", {

        email: `unknown-${suffix}@example.test`,

        password: "wrong-password"

    })

    assert.equal(wrongPassword.status, 401)

    assert.equal(unknownAccount.status, 401)

    assert.equal(

        wrongPassword.body.message,

        unknownAccount.body.message

    )

    const login = await post("/login", {

        email: ` ${adminEmail.toUpperCase()} `,

        password

    })

    assert.equal(login.status, 200)

    const accessToken = login.body.accessToken

    const cookie = getRefreshCookie(login)

    const refreshToken = getRawToken(cookie)

    assert.equal(login.body.refreshToken, undefined)

    assert.equal(login.body.user.password, undefined)

    const claims = verifyAccessToken(accessToken)

    verifyRefreshToken(refreshToken)

    console.log(

        "[PASS] Login validation, normalized email, generic credential errors and secure cookie"

    )

    // ==================== TEST 3 ====================

    const getMe = token => {

        return request("/me", {

            headers: {

                Authorization: `Bearer ${token}`

            }
        })
    }

    const validAccess = await getMe(accessToken)

    assert.equal(validAccess.status, 200)

    assert.equal(validAccess.body.user.password, undefined)

    const wrongTokenType = await getMe(refreshToken)

    assert.equal(wrongTokenType.status, 401)

    const noExpiryClaims = { ...claims }

    delete noExpiryClaims.exp

    const noExpiryToken = jwt.sign(

        noExpiryClaims,

        process.env.ACCESS_TOKEN_SECRET,

        { algorithm: "HS256" }

    )

    const missingExpiry = await getMe(noExpiryToken)

    assert.equal(missingExpiry.status, 401)

    // Simulate a signed token containing an outdated role.

    const staleRoleToken = jwt.sign(

        {

            ...claims,

            role: "dispatcher"

        },

        process.env.ACCESS_TOKEN_SECRET,

        { algorithm: "HS256" }

    )

    const staleRole = await getMe(staleRoleToken)

    assert.equal(staleRole.status, 401)

    await testSocket(accessToken)

    await testSocket(staleRoleToken, "TOKEN_OUTDATED")

    await testSocket(refreshToken, "INVALID_TOKEN")

    console.log(

        "[PASS] JWT claim validation, outdated role rejection and socket authentication"

    )

    // ==================== TEST 4 ====================

    const crossSite = await post(

        "/refresh",

        {},

        {

            Cookie: cookie,

            "Sec-Fetch-Site": "cross-site"

        }
    )

    assert.equal(crossSite.status, 403)

    // Two concurrent attempts with the same refresh token.

    const results = await Promise.all([

        post("/refresh", {}, { Cookie: cookie }),

        post("/refresh", {}, { Cookie: cookie })

    ])

    const statuses = results

        .map(result => result.status)

        .sort((a, b) => a - b)

    assert.deepEqual(statuses, [200, 401])

    const successfulRefresh = results.find(

        result => result.status === 200

    )

    const replacementCookie = getRefreshCookie(

        successfulRefresh

    )

    const replacementToken = getRawToken(

        replacementCookie

    )

    assert.notEqual(replacementToken, refreshToken)

    const revokedRecord = await RefreshToken.findOne({

        token: hashToken(refreshToken),

        userId: adminId

    })

    assert.equal(revokedRecord.isRevoked, true)

    const activeRecord = await RefreshToken.findOne({

        token: hashToken(replacementToken),

        userId: adminId

    })

    assert.equal(activeRecord.isRevoked, false)

    const refreshedAccess = await getMe(

        successfulRefresh.body.accessToken

    )

    assert.equal(refreshedAccess.status, 200)

    const logout = await post(

        "/logout",

        {},

        { Cookie: replacementCookie }

    )

    assert.equal(logout.status, 200)

    const revokedRefresh = await post(

        "/refresh",

        {},

        { Cookie: replacementCookie }

    )

    assert.equal(revokedRefresh.status, 401)

    console.log(

        "[PASS] Cross-site rejection, atomic refresh rotation, replay prevention and logout"

    )

    console.log(

        "\nAll 4 authentication hardening tests passed."

    )
}

// ==================== REMOVE TEMPORARY FIXTURES ====================

const cleanup = async () => {

    if (mongoose.connection.readyState !== 1) {

        return
    }

    const company = await Company.findOne({

        email: companyEmail

    })

    if (!company) {

        return
    }

    const admin = await User.findOne({

        email: adminEmail,

        companyId: company._id

    })

    if (admin) {

        await RefreshToken.deleteMany({

            userId: admin._id

        })

        await User.deleteOne({

            _id: admin._id,

            companyId: company._id,

            email: adminEmail

        })
    }

    await Company.deleteOne({

        _id: company._id,

        email: companyEmail

    })

    console.log("Temporary authentication fixtures removed.")
}

run()

    .catch(error => {

        console.error("[FAIL]", error.message)

        process.exitCode = 1

    })

    .finally(async () => {

        try {

            await cleanup()

        } catch (error) {

            console.error(
                "Fixture cleanup failed:",
                error.message
            )

            process.exitCode = 1

        } finally {

            await mongoose.disconnect()
        }
    })