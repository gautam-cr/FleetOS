const {

    toAuditId,

    enqueueAuditEvent

} = require("../services/auditLogServices")

// ==================== AUDITED ROUTES ====================

// Each entry contains:
// method, route template, action, resource type, response field.

const routeDefinitions = [

    // Authentication

    [
        "POST", "/api/auth/register-company",
        "company.register", "company", "company"
    ],

    [
        "POST", "/api/auth/login",
        "auth.login", "user", "user"
    ],

    [
        "POST", "/api/auth/refresh",
        "auth.refresh"
    ],

    [
        "POST", "/api/auth/logout",
        "auth.logout"
    ],

    // Companies

    [
        "GET", "/api/companies",
        "company.list"
    ],

    [
        "GET", "/api/companies/me",
        "company.view_own", "company", "company"
    ],

    [
        "GET", "/api/companies/:id",
        "company.view", "company", "company"
    ],

    [
        "PATCH", "/api/companies/me",
        "company.update", "company", "company"
    ],

    [
        "PATCH", "/api/companies/:id/activate",
        "company.activate", "company", "company"
    ],

    [
        "PATCH", "/api/companies/:id/deactivate",
        "company.deactivate", "company", "company"
    ],

    // Employees

    [
        "POST", "/api/users",
        "user.create", "user", "user"
    ],

    [
        "PATCH", "/api/users/:id",
        "user.update", "user", "user"
    ],

    [
        "PATCH", "/api/users/:id/role",
        "user.update_role", "user", "user"
    ],

    [
        "PATCH", "/api/users/:id/activate",
        "user.activate", "user", "user"
    ],

    [
        "PATCH", "/api/users/:id/deactivate",
        "user.deactivate", "user", "user"
    ],

    // Drivers

    [
        "POST", "/api/drivers",
        "driver.create", "driver", "driver"
    ],

    [
        "PATCH", "/api/drivers/:id",
        "driver.update", "driver", "driver"
    ],

    [
        "PATCH", "/api/drivers/:id/license",
        "driver.update_license", "driver", "driver"
    ],

    [
        "PATCH", "/api/drivers/me/availability",
        "driver.update_own_availability", "driver", "driver"
    ],

    [
        "PATCH", "/api/drivers/:id/availability",
        "driver.update_availability", "driver", "driver"
    ],

    // Vehicles

    [
        "POST", "/api/vehicles",
        "vehicle.create", "vehicle", "vehicle"
    ],

    [
        "PATCH", "/api/vehicles/:id",
        "vehicle.update", "vehicle", "vehicle"
    ],

    [
        "PATCH", "/api/vehicles/:id/documents",
        "vehicle.update_documents", "vehicle", "vehicle"
    ],

    [
        "PATCH", "/api/vehicles/:id/availability",
        "vehicle.update_availability", "vehicle", "vehicle"
    ],

    [
        "PATCH", "/api/vehicles/:id/assign-driver",
        "vehicle.assign_driver", "vehicle", "vehicle"
    ],

    [
        "PATCH", "/api/vehicles/:id/unassign-driver",
        "vehicle.unassign_driver", "vehicle", "vehicle"
    ],

    // Deliveries

    [
        "POST", "/api/deliveries",
        "delivery.create", "delivery", "delivery"
    ],

    [
        "PATCH", "/api/deliveries/:id",
        "delivery.update", "delivery", "delivery"
    ],

    [
        "PATCH", "/api/deliveries/:id/status",
        "delivery.update_status", "delivery", "delivery"
    ],

    // Trips

    [
        "POST", "/api/trips",
        "trip.create", "trip", "trip"
    ],

    [
        "PATCH", "/api/trips/:id/start",
        "trip.start", "trip", "trip"
    ],

    [
        "PATCH", "/api/trips/:id/complete",
        "trip.complete", "trip", "trip"
    ],

    [
        "PATCH", "/api/trips/:id/cancel",
        "trip.cancel", "trip", "trip"
    ],

    [
        "PATCH", "/api/trips/:id/fail",
        "trip.fail", "trip", "trip"
    ],

    [
        "PATCH", "/api/trips/:id/deliveries/:deliveryId/pickup",
        "trip.delivery_pickup", "delivery", "delivery"
    ],

    [
        "PATCH", "/api/trips/:id/deliveries/:deliveryId/arrive",
        "trip.delivery_arrive", "delivery", "delivery"
    ],

    [
        "PATCH", "/api/trips/:id/deliveries/:deliveryId/complete",
        "trip.delivery_complete", "delivery", "delivery"
    ],

    // Routing

    [
        "POST", "/api/routes/trips/:tripId/generate",
        "route.generate", "trip_route", "route"
    ],

    // Notifications

    [
        "PATCH", "/api/notifications/read-all",
        "notification.read_all"
    ],

    [
        "PATCH", "/api/notifications/:id/read",
        "notification.read", "notification", "notification"
    ],

    // Alerts

    [
        "PATCH", "/api/alerts/:id/acknowledge",
        "alert.acknowledge", "alert", "alert"
    ],

    [
        "PATCH", "/api/alerts/:id/resolve",
        "alert.resolve", "alert", "alert"
    ],

    // Analytics

    [
        "GET", "/api/analytics/reports/:type",
        "analytics.export_report"
    ],

    [
        "GET", "/api/analytics/platform/overview",
        "analytics.platform_overview"
    ],

    [
        "GET", "/api/analytics/platform/companies",
        "analytics.platform_companies"
    ],

    [
        "GET", "/api/analytics/platform/companies/:id",
        "analytics.platform_company", "company", "company"
    ]

]

// ==================== COMPILE ROUTE TEMPLATES ====================

const rules = routeDefinitions.map(

    ([method, route, action, resourceType, responseField]) => {

        const pattern = route.split("/").map(part => {

            if (part.startsWith(":")) {

                return "([^/]+)"
            }

            return part.replace(

                /[.*+?^${}()|[\]\\]/g,

                "\\$&"

            )

        }).join("/")

        return {

            method,

            route,

            action,

            resourceType,

            responseField,

            pattern: new RegExp(`^${pattern}/?$`, "i")

        }
    }

)

const supportedMethods = new Set([

    "GET", "POST", "PUT", "PATCH", "DELETE", "HEAD"

])

const reportTypes = new Set([

    "overview", "deliveries", "trips",

    "fleet", "drivers", "routes", "trends"

])

const allowedStatuses = new Set([

    "active", "inactive", "available",

    "unavailable", "off_duty", "maintenance",

    "assigned", "on_trip", "created",

    "in_transit", "arrived", "delivered",

    "in_progress", "completed", "cancelled",

    "failed", "open", "acknowledged", "resolved"

])

const allowedRoles = new Set([

    "super_admin", "company_admin",

    "dispatcher", "driver", "customer"

])

// ==================== MATCH AUDIT RULE ====================

const findRule = (method, path) => {

    for (const rule of rules) {

        if (rule.method !== method) {

            continue
        }

        const match = rule.pattern.exec(path)

        if (match) {

            return { rule, parameters: match.slice(1) }
        }
    }

    return null
}

// ==================== SAFE RESPONSE METADATA ====================

const extractResponseMetadata = (rule, body) => {

    if (!body || body.success !== true) {

        return {}
    }

    const result = {}

    const details = {}

    if (rule.resourceType && rule.responseField) {

        const resource = body[rule.responseField]

        const id = toAuditId(

            resource?._id ??

            resource?.id ??

            (

                rule.resourceType === "company"

                    ? resource?.companyId

                    : null

            )

        )

        if (id) {

            result.resourceType = rule.resourceType

            result.resourceId = id
        }

        if (

            rule.action === "user.update_role" &&

            allowedRoles.has(resource?.role)

        ) {

            details.newRole = resource.role
        }

        if (typeof resource?.isActive === "boolean") {

            details.newIsActive = resource.isActive
        }

        const status =

            resource?.status ??

            resource?.availabilityStatus

        if (allowedStatuses.has(status)) {

            details.newStatus = status
        }
    }

    if (

        rule.action === "notification.read_all" &&

        Number.isSafeInteger(body.markedCount) &&

        body.markedCount >= 0 &&

        body.markedCount <= 1000000

    ) {

        details.itemCount = body.markedCount
    }

    if (Object.keys(details).length) {

        result.details = details
    }

    return result
}

// ==================== SECURITY EVENT CLASSIFICATION ====================

const isSecurityStatus = status => {

    return [

        400, 401, 403, 413, 414, 415, 422, 429

    ].includes(status) || status >= 500
}

const getSecurityAction = status => {

    if (status === 401 || status === 403) {

        return "security.access_rejected"
    }

    if (status === 429) {

        return "security.rate_limited"
    }

    if (status >= 500) {

        return "security.server_error"
    }

    return "security.invalid_request"
}

const getReasonCode = (status, action, aborted) => {

    if (aborted) {

        return "request_aborted"
    }

    if (status === 401) {

        return action === "auth.login"

            ? "invalid_credentials"

            : "invalid_token"
    }

    if (status === 403) return "access_denied"

    if (status === 404) return "not_found"

    if (status === 409) return "conflict"

    if (status === 429) return "rate_limited"

    if (status >= 500) return "internal_error"

    if ([400, 413, 414, 415, 422].includes(status)) {

        return "invalid_input"
    }

    return "other"
}

// ==================== AUDIT MIDDLEWARE ====================

const auditLogMiddleware = (req, res, next) => {

    if (!supportedMethods.has(req.method)) {

        return next()
    }

    // Only use the raw path for matching.
    // Never persist it or the query string.

    const path = (req.originalUrl || req.url).split("?")[0]

    const matched = findRule(req.method, path)

    let responseMetadata = {}

    let finalized = false

    // Capture only allowlisted identifiers and states.
    // Never retain the full response body.

    if (matched) {

        const originalJson = res.json

        res.json = function (body) {

            if (

                this.statusCode >= 200 &&

                this.statusCode < 300

            ) {

                try {

                    responseMetadata = extractResponseMetadata(

                        matched.rule,

                        body

                    )

                } catch {

                    responseMetadata = {}
                }
            }

            return originalJson.call(this, body)
        }
    }

    const finalize = (statusCode, aborted = false) => {

        if (finalized) {

            return
        }

        finalized = true

        try {

            if (

                !matched &&

                !isSecurityStatus(statusCode) &&

                !aborted

            ) {

                return
            }

            const success =

                !aborted &&

                statusCode >= 200 &&

                statusCode < 400

            const action = matched?.rule.action ||

                (

                    aborted

                        ? "security.request_aborted"

                        : getSecurityAction(statusCode)

                )

            // req.auditActor is set only after
            // successful server-side identity verification.

            const actor = req.auditActor || {

                actorType: "anonymous",

                actorUserId: null,

                actorRole: null,

                actorCompanyId: null

            }

            let companyId = actor.actorCompanyId || null

            // Resource details are only trusted after success.

            const metadata = success

                ? { ...responseMetadata }

                : {}

            // Super Admin mutations affecting a verified
            // company are recorded in that tenant's history.

            if (

                success &&

                actor.actorRole === "super_admin" &&

                [

                    "company.activate",

                    "company.deactivate"

                ].includes(action) &&

                metadata.resourceType === "company"

            ) {

                companyId = metadata.resourceId
            }

            if (

                success &&

                actor.actorUserId &&

                ["auth.refresh", "auth.logout"].includes(action)

            ) {

                metadata.resourceType = "user"

                metadata.resourceId = actor.actorUserId
            }

            // CSV exports use res.send(), not res.json().

            if (

                success &&

                action === "analytics.export_report"

            ) {

                let reportType = null

                try {

                    reportType = decodeURIComponent(

                        matched.parameters[0]

                    )

                } catch {}

                if (reportTypes.has(reportType)) {

                    const contentType = String(

                        res.getHeader("Content-Type") || ""

                    ).toLowerCase()

                    metadata.details = {

                        reportType,

                        reportFormat: contentType.startsWith("text/csv")

                            ? "csv"

                            : "json"

                    }
                }
            }

            let outcome = "failure"

            if (success) {

                outcome = "success"

            } else if (

                !aborted &&

                [401, 403, 429].includes(statusCode) &&

                !(action === "auth.login" && statusCode === 401)

            ) {

                outcome = "denied"
            }

            enqueueAuditEvent({

                scope: companyId ? "tenant" : "platform",

                companyId,

                ...actor,

                action,

                outcome,

                reasonCode: success

                    ? null

                    : getReasonCode(statusCode, action, aborted),

                source: "http",

                requestId: req.requestId,

                method: req.method,

                route: matched?.rule.route || null,

                statusCode,

                ...metadata

            })

        } catch {

            console.warn(

                "FleetOS could not generate an audit event"

            )
        }
    }

    // A response is finalized only once.

    res.once("finish", () => {

        finalize(res.statusCode)

    })

    res.once("close", () => {

        if (!res.writableFinished) {

            finalize(499, true)
        }

    })

    return next()
}

module.exports = auditLogMiddleware