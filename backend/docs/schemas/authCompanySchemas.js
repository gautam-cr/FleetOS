const {
    schemaRef,
    successSchema
} = require("../openapiHelpers")

const roles = [
    "super_admin",
    "company_admin",
    "dispatcher",
    "driver",
    "customer"
]

const requiredText = (maxLength, example) => ({
    type: "string",
    minLength: 1,
    maxLength,
    example
})

const email = {
    type: "string",
    format: "email",
    maxLength: 254
}

const nullableCompanyId = {
    type: "string",
    pattern: "^[a-fA-F0-9]{24}$",
    nullable: true
}

const timestamps = {
    createdAt: {
        type: "string",
        format: "date-time"
    },
    updatedAt: {
        type: "string",
        format: "date-time"
    }
}

const accessToken = {
    type: "string",
    description: "JWT access token valid for 15 minutes",
    example: "<access-token>"
}

const userSummaryProperties = {
    id: schemaRef("ObjectId"),
    name: { type: "string" },
    email,
    role: {
        type: "string",
        enum: roles
    },
    companyId: nullableCompanyId
}

const schemas = {

    RegisterCompanyRequest: {
        type: "object",
        additionalProperties: false,

        required: [
            "companyName",
            "companyEmail",
            "companyPhone",
            "address",
            "city",
            "adminName",
            "adminEmail",
            "adminPhone",
            "password"
        ],

        properties: {
            companyName: requiredText(
                120, "Example Logistics"
            ),

            companyEmail: {
                ...email,
                example: "office@example.com"
            },

            companyPhone: requiredText(
                30, "9000000001"
            ),

            address: requiredText(
                500, "Example Industrial Park"
            ),

            city: requiredText(100, "Aluva"),

            state: {
                type: "string",
                maxLength: 100,
                nullable: true,
                default: "Kerala"
            },

            gstNumber: {
                type: "string",
                maxLength: 32,
                nullable: true
            },

            adminName: requiredText(
                120, "Example Administrator"
            ),

            adminEmail: {
                ...email,
                example: "admin@example.com"
            },

            adminPhone: requiredText(
                30, "9000000002"
            ),

            password: {
                type: "string",
                format: "password",
                minLength: 8,
                maxLength: 72,
                writeOnly: true,
                description:
                    "At least 8 characters and at most 72 UTF-8 bytes"
            }
        }
    },

    LoginRequest: {
        type: "object",
        additionalProperties: false,
        required: ["email", "password"],
        properties: {
            email: {
                ...email,
                example: "admin@example.com"
            },

            password: {
                type: "string",
                format: "password",
                minLength: 1,
                maxLength: 72,
                writeOnly: true,
                description: "Maximum 72 UTF-8 bytes"
            }
        }
    },

    Company: {
        type: "object",

        required: [
            "_id",
            "name",
            "email",
            "phone",
            "address",
            "city",
            "isActive"
        ],

        properties: {
            _id: schemaRef("ObjectId"),
            name: { type: "string" },
            email,
            phone: { type: "string" },
            address: { type: "string" },
            city: { type: "string" },
            state: { type: "string" },
            gstNumber: { type: "string" },
            isActive: { type: "boolean" },
            ...timestamps,
            __v: { type: "integer" }
        }
    },

    AuthUserSummary: {
        type: "object",
        required: ["id", "name", "email", "role"],
        properties: userSummaryProperties
    },

    CurrentUser: {
        type: "object",

        required: [
            "_id",
            "name",
            "email",
            "phone",
            "role",
            "isActive"
        ],

        properties: {
            _id: schemaRef("ObjectId"),
            name: { type: "string" },
            email,
            phone: { type: "string" },
            role: {
                type: "string",
                enum: roles
            },
            companyId: nullableCompanyId,
            isActive: { type: "boolean" },
            ...timestamps,
            __v: { type: "integer" }
        }
    },

    RegisterCompanyResponse: successSchema({
        message: {
            type: "string",
            example: "Company registered successfully"
        },
        company: schemaRef("Company"),
        admin: schemaRef("AuthUserSummary")
    }),

    LoginResponse: successSchema({
        message: {
            type: "string",
            example: "Login successful"
        },
        accessToken,
        user: schemaRef("AuthUserSummary")
    }),

    CurrentUserResponse: successSchema({
        user: schemaRef("CurrentUser")
    }),

    RefreshResponse: successSchema({
        message: {
            type: "string",
            example: "Token refreshed successfully"
        },
        accessToken
    }),

    LogoutResponse: successSchema({
        message: {
            type: "string",
            example: "Logout successful"
        }
    }),

    CompanyResponse: successSchema({
        company: schemaRef("Company")
    }),

    CompanyUpdateResponse: successSchema({
        message: {
            type: "string",
            example: "Company updated successfully"
        },
        company: schemaRef("Company")
    }),

    CompanyStatusResponse: successSchema({
        message: {
            type: "string",
            example: "Company activated successfully"
        },
        company: schemaRef("Company")
    }),

    UpdateCompanyRequest: {
        type: "object",
        additionalProperties: false,
        minProperties: 1,

        properties: {
            name: {
                type: "string",
                minLength: 1
            },
            phone: {
                type: "string",
                minLength: 1
            },
            address: {
                type: "string",
                minLength: 1
            },
            city: {
                type: "string",
                minLength: 1
            },
            state: {
                type: "string",
                minLength: 1
            },
            gstNumber: {
                type: "string",
                description:
                    "An empty string clears the GST number"
            }
        }
    },

    CompanyPagination: {
        type: "object",
        required: [
            "currentPage",
            "limit",
            "totalCompanies",
            "totalPages",
            "hasNextPage",
            "hasPreviousPage"
        ],
        properties: {
            currentPage: {
                type: "integer",
                example: 1
            },
            limit: {
                type: "integer",
                example: 10
            },
            totalCompanies: {
                type: "integer",
                example: 25
            },
            totalPages: {
                type: "integer",
                example: 3
            },
            hasNextPage: {
                type: "boolean",
                example: true
            },
            hasPreviousPage: {
                type: "boolean",
                example: false
            }
        }
    },

    CompanyListResponse: successSchema({
        count: {
            type: "integer",
            description: "Number of companies on this page"
        },

        pagination: schemaRef("CompanyPagination"),

        companies: {
            type: "array",
            items: schemaRef("Company")
        }
    })
}

module.exports = schemas