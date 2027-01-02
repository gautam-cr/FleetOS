const { jsonResponse } = require("./openapiHelpers")

const authPaths = require("./paths/authPaths")
const companyPaths = require("./paths/companyPaths")

const authCompanySchemas = require(
    "./schemas/authCompanySchemas"
)

const socketEvents = require("./socketEvents")


// ==================== FEATURE MODULES ====================

const featureModules = [

    require("./paths/userPaths"),
    require("./paths/driverPaths"),
    require("./paths/vehiclePaths"),
    require("./paths/deliveryPaths"),
    require("./paths/tripPaths"),

    require("./paths/gpsPaths"),
    require("./paths/routingPaths"),

    require("./paths/notificationPaths"),
    require("./paths/alertPaths"),
    require("./paths/analyticsPaths"),
    require("./paths/platformAnalyticsPaths"),
    require("./paths/auditLogPaths")
]


// ==================== MERGE DOCUMENTATION ====================

const featurePaths = Object.assign(
    {},
    ...featureModules.map(module => module.paths)
)

const featureSchemas = Object.assign(
    {},
    ...featureModules.map(module => module.schemas)
)


// ==================== ERROR RESPONSE ====================

const errorResponse = description =>
    jsonResponse(description, "ErrorResponse")


// ==================== OPENAPI DOCUMENT ====================

const openApiDocument = {

    openapi: "3.0.3",

    info: {
        title: "FleetOS API",
        version: "1.0.0",
        description:
            "Multi-tenant fleet management, logistics, dispatch, GPS tracking, route optimization, notifications, alerts, analytics and audit logging platform."
    },

    servers: [
        {
            url: "/",
            description: "Current FleetOS server"
        }
    ],

    tags: [

        { name: "Health" },
        { name: "Authentication" },
        { name: "Companies" },
        { name: "Employees" },
        { name: "Drivers" },
        { name: "Vehicles" },
        { name: "Deliveries" },
        { name: "Trips" },
        { name: "GPS Tracking" },
        { name: "Routing" },
        { name: "Notifications" },
        { name: "Alerts" },
        { name: "Analytics" },
        { name: "Platform Analytics" },
        { name: "Audit Logs" }
    ],

    "x-socket-io": socketEvents,

    paths: {

        "/": {

            get: {
                tags: ["Health"],
                operationId: "getApiHealth",
                summary: "Check FleetOS API",
                security: [],

                responses: {
                    200: jsonResponse(
                        "API is running",
                        "ApiHealth"
                    )
                }
            }
        },

        "/health/live": {

            get: {
                tags: ["Health"],
                operationId: "getLiveness",
                summary: "Check server liveness",
                security: [],

                responses: {
                    200: jsonResponse(
                        "Server is alive",
                        "Liveness"
                    )
                }
            }
        },

        "/health/ready": {

            get: {
                tags: ["Health"],
                operationId: "getReadiness",
                summary: "Check server readiness",
                security: [],

                responses: {

                    200: jsonResponse(
                        "Server is ready",
                        "Readiness"
                    ),

                    503: {
                        ...jsonResponse(
                            "Server is not ready",
                            "NotReady"
                        ),

                        headers: {

                            "Retry-After": {

                                schema: {
                                    type: "string",
                                    example: "5"
                                }
                            }
                        }
                    }
                }
            }
        },

        ...authPaths,
        ...companyPaths,
        ...featurePaths
    },

    components: {

        securitySchemes: {

            bearerAuth: {
                type: "http",
                scheme: "bearer",
                bearerFormat: "JWT",
                description:
                    "Enter the access token without the Bearer prefix."
            },

            refreshCookie: {
                type: "apiKey",
                in: "cookie",
                name: "refreshToken",
                description:
                    "HttpOnly refresh cookie managed by the browser."
            }
        },

        schemas: {

            GeoPoint: {
                type: "object",

                required: [
                    "type",
                    "coordinates"
                ],

                properties: {

                    type: {
                        type: "string",
                        enum: ["Point"],
                        example: "Point"
                    },

                    coordinates: {
                        type: "array",
                        minItems: 2,
                        maxItems: 2,

                        items: {
                            type: "number"
                        },

                        description:
                            "Longitude followed by latitude",

                        example: [76.35, 10.1]
                    }
                }
            },

            ObjectId: {
                type: "string",
                pattern: "^[a-fA-F0-9]{24}$",
                example: "507f1f77bcf86cd799439011"
            },

            ApiHealth: {
                type: "object",

                required: [
                    "success",
                    "message"
                ],

                properties: {

                    success: {
                        type: "boolean",
                        example: true
                    },

                    message: {
                        type: "string",
                        example: "FleetOS API is running"
                    }
                }
            },

            Liveness: {
                type: "object",

                required: [
                    "success",
                    "status"
                ],

                properties: {

                    success: {
                        type: "boolean",
                        example: true
                    },

                    status: {
                        type: "string",
                        enum: ["alive"]
                    }
                }
            },

            Readiness: {
                type: "object",

                required: [
                    "success",
                    "status"
                ],

                properties: {

                    success: {
                        type: "boolean",
                        example: true
                    },

                    status: {
                        type: "string",
                        enum: ["ready"]
                    }
                }
            },

            NotReady: {
                type: "object",

                required: [
                    "success",
                    "status"
                ],

                properties: {

                    success: {
                        type: "boolean",
                        example: false
                    },

                    status: {
                        type: "string",
                        enum: ["not_ready"]
                    }
                }
            },

            ErrorResponse: {
                type: "object",

                required: [
                    "success",
                    "message",
                    "requestId"
                ],

                properties: {

                    success: {
                        type: "boolean",
                        example: false
                    },

                    type: {
                        type: "string"
                    },

                    message: {
                        type: "string"
                    },

                    requestId: {
                        type: "string",
                        format: "uuid",
                        nullable: true
                    }
                }
            },

            ...authCompanySchemas,
            ...featureSchemas
        },

        responses: {

            BadRequest:
                errorResponse("Invalid request"),

            Unauthorized:
                errorResponse("Authentication required"),

            Forbidden:
                errorResponse("Access denied"),

            NotFound:
                errorResponse("Resource not found"),

            Conflict:
                errorResponse("Resource conflict"),

            PayloadTooLarge:
                errorResponse("Request payload too large"),

            UnsupportedMediaType:
                errorResponse("Unsupported media type"),

            RateLimited: {

                ...errorResponse("Too many requests"),

                headers: {

                    "Retry-After": {
                        schema: {
                            type: "string"
                        }
                    }
                }
            },

            InternalError:
                errorResponse("Internal server error"),

            ServiceUnavailable: {

                ...errorResponse(
                    "Service temporarily unavailable"
                ),

                headers: {

                    "Retry-After": {

                        schema: {
                            type: "string",
                            example: "5"
                        }
                    }
                }
            }
        }
    }
}

module.exports = openApiDocument