const {

    getAuditLogsService,

    getAuditLogByIdService

} = require("../services/auditLogQueryServices")


// ==================== COMPANY AUDIT LOGS ====================

const getCompanyAuditLogs = async (req, res) => {

    const result = await getAuditLogsService(

        {

            userId: req.user.userId,

            companyId: req.companyId,

            platform: false
        },

        req.query
    )

    res.setHeader(
        "Cache-Control",
        "private, no-store"
    )

    res.status(200).json({

        success: true,

        message: "Company audit logs retrieved successfully",

        ...result
    })
}


// ==================== COMPANY AUDIT LOG DETAILS ====================

const getCompanyAuditLogById = async (req, res) => {

    const auditLog = await getAuditLogByIdService(

        {

            userId: req.user.userId,

            companyId: req.companyId,

            platform: false
        },

        req.params.id,

        req.query
    )

    res.setHeader(
        "Cache-Control",
        "private, no-store"
    )

    res.status(200).json({

        success: true,

        auditLog
    })
}


// ==================== PLATFORM AUDIT LOGS ====================

const getPlatformAuditLogs = async (req, res) => {

    const result = await getAuditLogsService(

        {

            userId: req.user.userId,

            companyId: null,

            platform: true
        },

        req.query
    )

    res.setHeader(
        "Cache-Control",
        "private, no-store"
    )

    res.status(200).json({

        success: true,

        message: "Platform audit logs retrieved successfully",

        ...result
    })
}


// ==================== PLATFORM AUDIT LOG DETAILS ====================

const getPlatformAuditLogById = async (req, res) => {

    const auditLog = await getAuditLogByIdService(

        {

            userId: req.user.userId,

            companyId: null,

            platform: true
        },

        req.params.id,

        req.query
    )

    res.setHeader(
        "Cache-Control",
        "private, no-store"
    )

    res.status(200).json({

        success: true,

        auditLog
    })
}


module.exports = {

    getCompanyAuditLogs,

    getCompanyAuditLogById,

    getPlatformAuditLogs,

    getPlatformAuditLogById
}