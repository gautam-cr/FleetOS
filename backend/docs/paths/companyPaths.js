const {
    jsonResponse,
    requestBody,
    errorResponses,
    pathId,
    queryParameter,
    bearerSecurity
} = require("../openapiHelpers")

const superAdmin = {
    tags: ["Companies"],
    security: bearerSecurity,
    "x-roles": ["super_admin"]
}

const companyAdmin = {
    tags: ["Companies"],
    security: bearerSecurity,
    "x-roles": ["company_admin"]
}

const companyId = pathId("id", "Company ObjectId")

module.exports = {

    "/api/companies": {

        get: {
            ...superAdmin,

            operationId: "getAllCompanies",
            summary: "Get all registered companies",

            description:
                "Super Admin only. Supports searching, " +
                "status filtering, sorting and pagination.",

            parameters: [

                queryParameter(
                    "search",
                    "Search name, email, phone, city, state or GST number",
                    {
                        type: "string",
                        maxLength: 100
                    }
                ),

                queryParameter(
                    "isActive",
                    "Filter companies by account status",
                    {
                        type: "string",
                        enum: ["true", "false"]
                    }
                ),

                queryParameter(
                    "page",
                    "Page number",
                    {
                        type: "integer",
                        minimum: 1,
                        maximum: 10000,
                        default: 1
                    }
                ),

                queryParameter(
                    "limit",
                    "Companies per page",
                    {
                        type: "integer",
                        minimum: 1,
                        maximum: 100,
                        default: 10
                    }
                ),

                queryParameter(
                    "sort",
                    "Company sorting order",
                    {
                        type: "string",
                        enum: [
                            "newest",
                            "oldest",
                            "name_asc",
                            "name_desc"
                        ],
                        default: "newest"
                    }
                )
            ],

            responses: {
                200: jsonResponse(
                    "Companies retrieved",
                    "CompanyListResponse"
                ),

                ...errorResponses([400, 401, 403])
            }
        }
    },

    "/api/companies/me": {

        get: {
            ...companyAdmin,

            operationId: "getOwnCompany",
            summary: "Get the administrator's own company",

            description:
                "Company Admin only. Company identity is " +
                "obtained from the authenticated account.",

            responses: {
                200: jsonResponse(
                    "Company retrieved",
                    "CompanyResponse"
                ),

                ...errorResponses([401, 403, 404])
            }
        },

        patch: {
            ...companyAdmin,

            operationId: "updateOwnCompany",
            summary: "Update own company details",

            description:
                "Company Admin only. Email, company ID and " +
                "activation status cannot be changed here.",

            requestBody: requestBody(
                "UpdateCompanyRequest"
            ),

            responses: {
                200: jsonResponse(
                    "Company updated",
                    "CompanyUpdateResponse"
                ),

                ...errorResponses([
                    400, 401, 403, 413, 415
                ])
            }
        }
    },

    "/api/companies/{id}": {

        get: {
            ...superAdmin,

            operationId: "getCompanyById",
            summary: "Get a company by ID",
            description: "Super Admin only.",

            parameters: [companyId],

            responses: {
                200: jsonResponse(
                    "Company retrieved",
                    "CompanyResponse"
                ),

                ...errorResponses([400, 401, 403, 404])
            }
        }
    },

    "/api/companies/{id}/activate": {

        patch: {
            ...superAdmin,

            operationId: "activateCompany",
            summary: "Activate a company",

            description:
                "Super Admin only. Sets company isActive to true.",

            parameters: [companyId],

            responses: {
                200: jsonResponse(
                    "Company activated",
                    "CompanyStatusResponse"
                ),

                ...errorResponses([400, 401, 403, 404])
            }
        }
    },

    "/api/companies/{id}/deactivate": {

        patch: {
            ...superAdmin,

            operationId: "deactivateCompany",
            summary: "Deactivate a company",

            description:
                "Super Admin only. Sets company isActive to false. " +
                "Company accounts are blocked by account verification.",

            parameters: [companyId],

            responses: {
                200: jsonResponse(
                    "Company deactivated",
                    "CompanyStatusResponse"
                ),

                ...errorResponses([400, 401, 403, 404])
            }
        }
    }
}