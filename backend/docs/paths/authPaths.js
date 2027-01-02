const {
    jsonResponse,
    requestBody,
    errorResponses,
    bearerSecurity,
    refreshSecurity
} = require("../openapiHelpers")

const cookieHeader = {
    "Set-Cookie": {
        description:
            "Browser-managed HttpOnly refresh cookie. " +
            "SameSite=Strict, Path=/api/auth, " +
            "Secure in production.",
        schema: {
            type: "string"
        }
    }
}

const cookieResponse = (description, schema) => ({
    ...jsonResponse(description, schema),
    headers: cookieHeader
})

module.exports = {

    "/api/auth/register-company": {

        post: {
            tags: ["Authentication"],
            operationId: "registerCompany",
            summary: "Register a company and its administrator",

            description:
                "Creates the company and company administrator " +
                "in one MongoDB transaction. Registration does " +
                "not automatically log the administrator in.",

            security: [],

            requestBody: requestBody(
                "RegisterCompanyRequest"
            ),

            responses: {
                201: jsonResponse(
                    "Company registered successfully",
                    "RegisterCompanyResponse"
                ),

                ...errorResponses([
                    400, 403, 409, 413, 415
                ])
            }
        }
    },

    "/api/auth/login": {

        post: {
            tags: ["Authentication"],
            operationId: "login",
            summary: "Authenticate a user",

            description:
                "Returns a 15-minute access token and sets " +
                "a 7-day HttpOnly refresh cookie. " +
                "Inactive users and companies are rejected.",

            security: [],

            requestBody: requestBody("LoginRequest"),

            responses: {
                200: cookieResponse(
                    "Login successful",
                    "LoginResponse"
                ),

                ...errorResponses([
                    400, 401, 403, 413, 415
                ])
            }
        }
    },

    "/api/auth/me": {

        get: {
            tags: ["Authentication"],
            operationId: "getCurrentUser",
            summary: "Get the authenticated user",

            description:
                "Returns the current user's profile after " +
                "verifying the access token and account status.",

            security: bearerSecurity,

            responses: {
                200: jsonResponse(
                    "Current user retrieved",
                    "CurrentUserResponse"
                ),

                ...errorResponses([401, 403, 404])
            }
        }
    },

    "/api/auth/refresh": {

        post: {
            tags: ["Authentication"],
            operationId: "refreshAccessToken",
            summary: "Refresh authentication tokens",

            description:
                "Uses the existing HttpOnly refresh cookie. " +
                "Revokes the old refresh token and issues new " +
                "tokens inside a transaction. No request body " +
                "or access token is required.",

            security: refreshSecurity,

            responses: {
                200: cookieResponse(
                    "Tokens refreshed successfully",
                    "RefreshResponse"
                ),

                ...errorResponses([400, 401, 403])
            }
        }
    },

    "/api/auth/logout": {

        post: {
            tags: ["Authentication"],
            operationId: "logout",
            summary: "Log out and revoke the refresh token",

            description:
                "Revokes the refresh token if present and " +
                "clears the authentication cookies. This " +
                "operation is idempotent. An already-issued " +
                "access token can remain valid until expiry.",

            security: [
                {},
                { refreshCookie: [] }
            ],

            responses: {
                200: {
                    ...jsonResponse(
                        "Logout successful",
                        "LogoutResponse"
                    ),

                    headers: {
                        "Set-Cookie": {
                            description:
                                "Clears the refresh cookie",
                            schema: {
                                type: "string"
                            }
                        }
                    }
                },

                ...errorResponses([400, 403])
            }
        }
    }
}