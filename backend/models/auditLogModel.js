const mongoose = require("mongoose")

const { randomUUID } = require("node:crypto")

const ObjectId = mongoose.Schema.Types.ObjectId

// ==================== CONSTANTS ====================

const roles = [

    "super_admin",

    "company_admin",

    "dispatcher",

    "driver",

    "customer"

]

const resourceTypes = [

    "company",

    "user",

    "driver",

    "vehicle",

    "delivery",

    "trip",

    "trip_route",

    "alert",

    "notification"

]

const reasonCodes = [

    "invalid_credentials",

    "invalid_token",

    "expired_token",

    "account_inactive",

    "company_inactive",

    "access_denied",

    "tenant_mismatch",

    "rate_limited",

    "invalid_input",

    "conflict",

    "not_found",

    "internal_error",

    "token_revoked",

    "token_reused",

    "role_changed",

    "origin_denied",

    "request_aborted",

    "other"

]

const operationalStatuses = [

    "active",

    "inactive",

    "available",

    "unavailable",

    "off_duty",

    "maintenance",

    "assigned",

    "on_trip",

    "created",

    "in_transit",

    "arrived",

    "delivered",

    "in_progress",

    "completed",

    "cancelled",

    "failed",

    "open",

    "acknowledged",

    "resolved"

]

const uuidPattern =
    /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i

const actionPattern =
    /^(auth|company|user|driver|vehicle|delivery|trip|gps|route|notification|alert|analytics|security|system)\.[a-z][a-z0-9_]{0,63}$/

const routePattern =
    /^\/api(?:\/[a-zA-Z0-9_-]+|\/:[a-zA-Z][a-zA-Z0-9_]*)*\/?$/

// ==================== RESTRICTED AUDIT DETAILS ====================

const auditDetailsSchema = new mongoose.Schema({

    previousRole: {

        type: String,

        enum: roles

    },

    newRole: {

        type: String,

        enum: roles

    },

    previousStatus: {

        type: String,

        enum: operationalStatuses

    },

    newStatus: {

        type: String,

        enum: operationalStatuses

    },

    previousIsActive: {

        type: Boolean

    },

    newIsActive: {

        type: Boolean

    },

    reportType: {

        type: String,

        enum: [

            "overview",

            "deliveries",

            "trips",

            "fleet",

            "drivers",

            "routes",

            "trends"

        ]

    },

    reportFormat: {

        type: String,

        enum: ["json", "csv"]

    },

    itemCount: {

        type: Number,

        min: 0,

        max: 1000000,

        validate: {

            validator: Number.isSafeInteger,

            message: "Item count must be an integer"

        }

    }

}, {

    _id: false,

    strict: "throw"

})

// ==================== AUDIT LOG SCHEMA ====================

const auditLogSchema = new mongoose.Schema({

    // ==================== EVENT IDENTIFICATION ====================

    eventId: {

        type: String,

        required: true,

        default: () => randomUUID(),

        match: uuidPattern

    },

    scope: {

        type: String,

        enum: ["tenant", "platform"],

        required: true

    },

    // Company affected by the action.
    // Platform-only audit events use null.

    companyId: {

        type: ObjectId,

        ref: "Company",

        default: null

    },

    // ==================== ACTOR IDENTIFICATION ====================

    actorType: {

        type: String,

        enum: ["user", "anonymous", "system"],

        required: true

    },

    actorUserId: {

        type: ObjectId,

        ref: "User",

        default: null

    },

    actorRole: {

        type: String,

        enum: [...roles, null],

        default: null

    },

    // Actor's own tenant, distinct from the affected company.

    actorCompanyId: {

        type: ObjectId,

        ref: "Company",

        default: null

    },

    // ==================== ACTION ====================

    action: {

        type: String,

        required: true,

        maxlength: 100,

        match: actionPattern

    },

    outcome: {

        type: String,

        enum: ["success", "failure", "denied"],

        required: true

    },

    reasonCode: {

        type: String,

        enum: [...reasonCodes, null],

        default: null

    },

    // ==================== RESOURCE ====================

    resourceType: {

        type: String,

        enum: [...resourceTypes, null],

        default: null

    },

    resourceId: {

        type: ObjectId,

        default: null

    },

    // ==================== REQUEST INFORMATION ====================

    source: {

        type: String,

        enum: ["http", "socket", "worker", "script"],

        required: true

    },

    requestId: {

        type: String,

        default: null,

        validate: {

            validator: value =>

                value == null ||

                uuidPattern.test(value),

            message: "Invalid request identifier"

        }

    },

    method: {

        type: String,

        enum: [

            "GET",

            "POST",

            "PUT",

            "PATCH",

            "DELETE",

            "HEAD",

            "OPTIONS",

            null

        ],

        default: null

    },

    // Store only the server-defined route template.
    // Never store the complete URL or query string.

    route: {

        type: String,

        default: null,

        maxlength: 250,

        validate: {

            validator: value =>

                value == null ||

                routePattern.test(value),

            message: "Invalid audit route template"

        }

    },

    statusCode: {

        type: Number,

        default: null,

        min: 200,

        max: 599,

        validate: {

            validator: value =>

                value == null ||

                Number.isInteger(value),

            message: "Invalid HTTP status code"

        }

    },

    // Optional future HMAC-based IP fingerprint.
    // Raw IP addresses are not stored.

    clientIpHash: {

        type: String,

        default: null,

        select: false,

        validate: {

            validator: value =>

                value == null ||

                /^[a-f0-9]{64}$/.test(value),

            message: "Invalid client fingerprint"

        }

    },

    // ==================== SAFE DETAILS ====================

    details: {

        type: auditDetailsSchema,

        default: undefined

    },

    // ==================== EVENT TIME ====================

    createdAt: {

        type: Date,

        default: Date.now,

        required: true,

        immutable: true

    }

}, {

    strict: "throw",

    versionKey: false,

    collection: "auditlogs"

})

// ==================== CROSS-FIELD VALIDATION ====================

auditLogSchema.pre("validate", function () {

    // ==================== SCOPE VALIDATION ====================

    if (

        this.scope === "tenant" &&

        !this.companyId

    ) {

        this.invalidate(

            "companyId",

            "Tenant audit events require a company"

        )
    }

    if (

        this.scope === "platform" &&

        this.companyId != null

    ) {

        this.invalidate(

            "companyId",

            "Platform audit events cannot contain a tenant ID"

        )
    }

    // ==================== ACTOR VALIDATION ====================

    if (this.actorType === "user") {

        if (!this.actorUserId || !this.actorRole) {

            this.invalidate(

                "actorUserId",

                "User audit events require an actor and role"

            )
        }

        if (this.actorRole === "super_admin") {

            if (this.actorCompanyId != null) {

                this.invalidate(

                    "actorCompanyId",

                    "Super Admin must not belong to a tenant"

                )
            }

        } else {

            if (

                this.scope !== "tenant" ||

                !this.actorCompanyId ||

                !this.companyId ||

                String(this.actorCompanyId) !==

                String(this.companyId)

            ) {

                this.invalidate(

                    "actorCompanyId",

                    "Actor and audit tenant must match"

                )
            }
        }

    } else {

        if (

            this.actorUserId != null ||

            this.actorRole != null ||

            this.actorCompanyId != null

        ) {

            this.invalidate(

                "actorUserId",

                "Anonymous and system events cannot contain a user identity"

            )
        }

        // Unauthenticated events must not be assigned
        // to a company based on unverified input.

        if (

            this.actorType === "anonymous" &&

            this.scope !== "platform"

        ) {

            this.invalidate(

                "scope",

                "Anonymous events require platform scope"

            )
        }
    }

    // ==================== RESOURCE VALIDATION ====================

    if (

        Boolean(this.resourceType) !==

        Boolean(this.resourceId)

    ) {

        this.invalidate(

            "resourceId",

            "Resource type and resource ID must both be present"

        )
    }

    if (

        this.scope === "tenant" &&

        this.resourceType === "company" &&

        String(this.resourceId) !== String(this.companyId)

    ) {

        this.invalidate(

            "resourceId",

            "Company resource must match the audit tenant"

        )
    }

    // ==================== HTTP VALIDATION ====================

    if (this.source === "http") {

        if (

            !this.requestId ||

            !this.method ||

            this.statusCode == null

        ) {

            this.invalidate(

                "requestId",

                "HTTP audit events require a request ID, method and status"

            )
        }

        if (

            this.outcome === "success" &&

            this.statusCode >= 400

        ) {

            this.invalidate(

                "statusCode",

                "Successful events cannot have an error status"

            )
        }

        if (

            ["failure", "denied"].includes(this.outcome) &&

            this.statusCode != null &&

            this.statusCode < 400

        ) {

            this.invalidate(

                "statusCode",

                "Failed or denied events require an error status"

            )
        }

    } else {

        if (

            this.method != null ||

            this.route != null ||

            this.statusCode != null

        ) {

            this.invalidate(

                "source",

                "Non-HTTP events cannot contain HTTP response details"

            )
        }
    }

    // ==================== OUTCOME VALIDATION ====================

    if (

        ["failure", "denied"].includes(this.outcome) &&

        !this.reasonCode

    ) {

        this.invalidate(

            "reasonCode",

            "Failed and denied events require a reason code"

        )
    }

    if (

        this.outcome === "success" &&

        this.reasonCode != null

    ) {

        this.invalidate(

            "reasonCode",

            "Successful events cannot have a failure reason"

        )
    }
})

// ==================== APPEND-ONLY PROTECTION ====================

const rejectMutation = function () {

    throw new Error(

        "Audit logs are append-only"

    )
}

// Prevent updates through document.save().

auditLogSchema.pre("save", function () {

    if (!this.isNew) {

        rejectMutation()
    }
})

// Prevent standard query update and delete operations.

for (const operation of [

    "updateOne",

    "updateMany",

    "findOneAndUpdate",

    "replaceOne",

    "findOneAndReplace",

    "deleteOne",

    "deleteMany",

    "findOneAndDelete"

]) {

    auditLogSchema.pre(

        operation,

        rejectMutation

    )
}

// Prevent direct document-level mutations.

auditLogSchema.pre(

    "deleteOne",

    {

        document: true,

        query: false

    },

    rejectMutation

)

auditLogSchema.pre(

    "updateOne",

    {

        document: true,

        query: false

    },

    rejectMutation

)

// Require new events to use Model.create() or save().
// Avoid mutation and validation bypass through bulk methods.

auditLogSchema.pre("bulkWrite", rejectMutation)

auditLogSchema.pre("insertMany", rejectMutation)

// Prevent write-producing aggregation operations
// through this model.

auditLogSchema.pre("aggregate", function () {

    if (

        this.pipeline().some(stage =>

            Object.hasOwn(stage, "$out") ||

            Object.hasOwn(stage, "$merge")

        )

    ) {

        rejectMutation()
    }
})

// ==================== DATABASE INDEXES ====================

// 1. Unique audit event identification.

auditLogSchema.index({

    eventId: 1

}, {

    unique: true,

    name: "unique_audit_event"

})

// 2. Company audit history.

auditLogSchema.index({

    companyId: 1,

    createdAt: -1,

    _id: -1

}, {

    name: "audit_company_history"

})

// 3. Platform-wide chronological history.

auditLogSchema.index({

    createdAt: -1,

    _id: -1

}, {

    name: "audit_global_history"

})

// 4. Actor activity.

auditLogSchema.index({

    companyId: 1,

    actorUserId: 1,

    createdAt: -1,

    _id: -1

}, {

    name: "audit_actor_history"

})

// 5. Action filtering.

auditLogSchema.index({

    companyId: 1,

    action: 1,

    createdAt: -1,

    _id: -1

}, {

    name: "audit_action_history"

})

// 6. Outcome filtering.

auditLogSchema.index({

    companyId: 1,

    outcome: 1,

    createdAt: -1,

    _id: -1

}, {

    name: "audit_outcome_history"

})

// 7. Resource activity history.

auditLogSchema.index({

    companyId: 1,

    resourceType: 1,

    resourceId: 1,

    createdAt: -1,

    _id: -1

}, {

    name: "audit_resource_history"

})

// 8. Request correlation.

auditLogSchema.index({

    requestId: 1

}, {

    name: "audit_request_correlation",

    partialFilterExpression: {

        requestId: {

            $type: "string"

        }
    }
})

module.exports = mongoose.model(

    "AuditLog",

    auditLogSchema

)