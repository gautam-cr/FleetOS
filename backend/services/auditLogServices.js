const { randomUUID } = require("node:crypto")

const AuditLog = require("../models/auditLogModel")
const User = require("../models/userModel")
const Company = require("../models/companyModel")
const RefreshToken = require("../models/refreshTokenModel")

const {
    verifyAccessToken,
    verifyRefreshToken,
    hashToken
} = require("../utils/generateToken")

// ==================== CONFIGURATION ====================

const roles = new Set([
    "super_admin",
    "company_admin",
    "dispatcher",
    "driver",
    "customer"
])

const MAX_PENDING_WRITES = 100

const MAX_ANONYMOUS_FAILURES_PER_MINUTE = 120

const pendingWrites = new Set()

let anonymousWindowStart = Date.now()

let anonymousFailureCount = 0

let droppedCount = 0

let failedCount = 0

let lastWarningAt = 0

// ==================== SAFE OBJECT ID ====================

const toAuditId = value => {

    if (value == null) {
        return null
    }

    const id = String(value)

    return /^[a-f0-9]{24}$/i.test(id)
        ? id.toLowerCase()
        : null
}

// ==================== TRUSTED ACTOR ====================

const getAuditActor = user => {

    if (!user || !roles.has(user.role)) {
        return null
    }

    const actorUserId = toAuditId(
        user._id ?? user.userId ?? user.id
    )

    const actorCompanyId = toAuditId(user.companyId)

    if (!actorUserId) {
        return null
    }

    if (user.role === "super_admin") {

        if (user.companyId != null) {
            return null
        }

    } else if (!actorCompanyId) {

        return null
    }

    return Object.freeze({

        actorType: "user",

        actorUserId,

        actorRole: user.role,

        actorCompanyId

    })
}

// ==================== SAFE OPERATIONAL WARNINGS ====================

const reportAuditIssue = message => {

    const now = Date.now()

    if (now - lastWarningAt >= 10000) {

        lastWarningAt = now

        console.warn("FleetOS audit warning:", {

            message,

            droppedCount,

            failedCount,

            pendingWrites: pendingWrites.size

        })
    }
}

// ==================== ISSUED TOKEN ACTOR ====================

// Used only for tokens issued by successful
// login and refresh services.

const attachIssuedActor = (req, accessToken) => {

    try {

        const decoded = verifyAccessToken(accessToken)

        const actor = getAuditActor(decoded)

        if (actor) {
            req.auditActor = actor
        }

    } catch {

        reportAuditIssue(
            "Unable to establish issued-token audit actor"
        )
    }
}

// ==================== LOGOUT ACTOR ====================

// Resolve an existing valid session before revoking it.

const resolveLogoutActor = async refreshToken => {

    if (typeof refreshToken !== "string") {

        return null
    }

    let decoded

    try {

        decoded = verifyRefreshToken(refreshToken)

    } catch {

        return null
    }

    try {

        const storedToken = await RefreshToken.findOne({

            token: hashToken(refreshToken),

            userId: decoded.userId,

            isRevoked: false,

            expiresAt: { $gt: new Date() }

        }).select("userId").lean()

        if (!storedToken) {

            return null
        }

        const user = await User.findOne({

            _id: storedToken.userId,

            isActive: true

        }).select("_id role companyId").lean()

        if (!user) {

            return null
        }

        if (user.role !== "super_admin") {

            const activeCompany = await Company.exists({

                _id: user.companyId,

                isActive: true

            })

            if (!activeCompany) {

                return null
            }
        }

        return getAuditActor(user)

    } catch {

        reportAuditIssue(
            "Unable to establish logout audit actor"
        )

        return null
    }
}

// ==================== AUDIT WRITE PROTECTION ====================

const allowAnonymousFailure = event => {

    if (

        event.actorType !== "anonymous" ||

        event.outcome === "success"

    ) {

        return true
    }

    const now = Date.now()

    if (now - anonymousWindowStart >= 60000) {

        anonymousWindowStart = now

        anonymousFailureCount = 0
    }

    if (

        anonymousFailureCount >=

        MAX_ANONYMOUS_FAILURES_PER_MINUTE

    ) {

        return false
    }

    anonymousFailureCount++

    return true
}

// ==================== PERSIST AUDIT EVENT ====================

const enqueueAuditEvent = event => {

    if (

        pendingWrites.size >= MAX_PENDING_WRITES ||

        !allowAnonymousFailure(event)

    ) {

        droppedCount++

        reportAuditIssue(
            "Audit capacity limit reached"
        )

        return false
    }

    const auditEvent = {

        ...event,

        eventId: randomUUID(),

        createdAt: new Date()

    }

    const write = Promise.resolve()

        .then(() => AuditLog.create(auditEvent))

        .catch(() => {

            failedCount++

            // Do not expose database error messages,
            // request data or authentication secrets.

            reportAuditIssue(
                "Audit event persistence failed"
            )
        })

        .finally(() => {

            pendingWrites.delete(write)
        })

    pendingWrites.add(write)

    return true
}

// ==================== WAIT FOR PENDING AUDIT WRITES ====================

// Will also be used during graceful shutdown in Phase 14.9.

const waitForPendingAuditWrites = async () => {

    await Promise.allSettled([...pendingWrites])
}

// ==================== AUDIT STATS ====================

const getAuditWriteStats = () => ({

    pendingWrites: pendingWrites.size,

    droppedCount,

    failedCount

})

module.exports = {

    toAuditId,

    getAuditActor,

    attachIssuedActor,

    resolveLogoutActor,

    enqueueAuditEvent,

    waitForPendingAuditWrites,

    getAuditWriteStats

}