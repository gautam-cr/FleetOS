const {
    SUPER_ADMIN,
    id,
    string,
    bool,
    integer,
    dateTime,
    enumOf,
    object,
    arrayOf,
    schemaRef,
    pathId,
    queryParameter,
    pagination,
    operation
} = require("../fleetHelpers")

const metrics = {
    type: "object",
    additionalProperties: true
}

const schemas = {

    PlatformCompanySummary: object({

        companyId: id,
        name: string,
        city: string,
        state: string,
        isActive: bool,
        enabledAccounts: integer,
        metrics
    }),

    PlatformOverview: object({

        generatedAt: dateTime,

        timezone: enumOf("Asia/Kolkata"),

        scope: enumOf(
            "all_registered_companies"
        ),

        today: object({
            startAt: dateTime,
            endExclusiveAt: dateTime
        }),

        companies: object({
            total: integer,
            active: integer,
            inactive: integer
        }),

        platformAdministrators: object({
            total: integer,
            active: integer,
            inactive: integer
        }),

        accountAccess: object({
            enabledTenantAccounts: integer,
            activeAccountFlagsInInactiveCompanies: integer
        }),

        metrics
    })
}

const op = (
    operationId,
    summary,
    properties,
    options = {}
) => {

    const result = operation(
        "Platform Analytics",
        SUPER_ADMIN,
        operationId,
        summary,
        properties,
        {
            message: true,
            ...options
        }
    )

    result.responses[200].headers = {

        "Cache-Control": {

            schema: {
                type: "string",
                example: "private, no-store"
            }
        }
    }

    return result
}

const paths = {

    "/api/analytics/platform/overview": {

        get: op(
            "getPlatformOverview",
            "Get platform-wide analytics",
            {
                overview: schemaRef("PlatformOverview")
            },
            {
                description:
                    "Super Admin only. Includes active and inactive registered companies."
            }
        )
    },

    "/api/analytics/platform/companies": {

        get: op(
            "getPlatformCompanies",
            "List company analytics summaries",
            {
                generatedAt: dateTime,

                timezone: enumOf("Asia/Kolkata"),

                filters: object({

                    status: enumOf(
                        "all",
                        "active",
                        "inactive"
                    ),

                    search: {
                        type: "string",
                        nullable: true
                    }
                }),

                companies: arrayOf(
                    schemaRef("PlatformCompanySummary")
                ),

                pagination: pagination(
                    "totalCompanies"
                )
            },
            {
                parameters: [

                    queryParameter(
                        "status",
                        "Company status",
                        {
                            ...enumOf(
                                "all",
                                "active",
                                "inactive"
                            ),
                            default: "all"
                        }
                    ),

                    queryParameter(
                        "search",
                        "Search companies",
                        string
                    ),

                    queryParameter(
                        "page",
                        "Page number",
                        {
                            type: "integer",
                            minimum: 1,
                            maximum: 100000,
                            default: 1
                        }
                    ),

                    queryParameter(
                        "limit",
                        "Page size",
                        {
                            type: "integer",
                            minimum: 1,
                            maximum: 100,
                            default: 20
                        }
                    )
                ]
            }
        )
    },

    "/api/analytics/platform/companies/{id}": {

        get: op(
            "getPlatformCompany",
            "Get individual company analytics",
            {
                generatedAt: dateTime,

                timezone: enumOf("Asia/Kolkata"),

                company: schemaRef(
                    "PlatformCompanySummary"
                )
            },
            {
                parameters: [
                    pathId("id", "Company ID")
                ]
            }
        )
    }
}

module.exports = { schemas, paths }
