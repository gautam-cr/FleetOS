const {

    getAllAlertsService,

    getAlertByIdService,

    acknowledgeAlertService,

    resolveAlertService

} = require("../services/alertServices")


// ==================== GET ALL ALERTS ====================

const getAllAlerts = async (req, res) => {

    const result = await getAllAlertsService(

        req.companyId,

        req.user.userId,

        req.query
    )

    res.status(200).json({

        success: true,

        message: "Alerts retrieved successfully",

        count: result.alerts.length,

        alerts: result.alerts,

        pagination: result.pagination
    })
}


// ==================== GET ALERT BY ID ====================

const getAlertById = async (req, res) => {

    const alert = await getAlertByIdService(

        req.companyId,

        req.user.userId,

        req.params.id
    )

    res.status(200).json({

        success: true,

        alert
    })
}


// ==================== ACKNOWLEDGE ALERT ====================

const acknowledgeAlert = async (req, res) => {

    const result = await acknowledgeAlertService(

        req.companyId,

        req.user.userId,

        req.params.id,

        req.body ?? {}
    )

    res.status(200).json({

        success: true,

        message: result.changed
            ? "Alert acknowledged successfully"
            : "Alert already acknowledged",

        changed: result.changed,

        alert: result.alert
    })
}


// ==================== RESOLVE ALERT ====================

const resolveAlert = async (req, res) => {

    const result = await resolveAlertService(

        req.companyId,

        req.user.userId,

        req.params.id,

        req.body
    )

    res.status(200).json({

        success: true,

        message: result.changed
            ? "Alert resolved successfully"
            : "Alert already resolved",

        changed: result.changed,

        alert: result.alert
    })
}


// ==================== EXPORTS ====================

module.exports = {

    getAllAlerts,

    getAlertById,

    acknowledgeAlert,

    resolveAlert
}