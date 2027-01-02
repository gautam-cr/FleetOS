// ==================== ROLES ====================

const ADMIN = ["company_admin"]

const OPERATIONS = [
    "company_admin",
    "dispatcher"
]

const DRIVER = ["driver"]

const CUSTOMER = ["customer"]

const SUPER_ADMIN = ["super_admin"]


// ==================== BASIC SCHEMAS ====================

const id = {
    type: "string",
    pattern: "^[a-fA-F0-9]{24}$",
    example: "507f1f77bcf86cd799439011"
}

const string = {
    type: "string"
}

const bool = {
    type: "boolean"
}

const number = {
    type: "number",
    minimum: 0
}

const integer = {
    type: "integer",
    minimum: 0
}

const date = {
    type: "string",
    format: "date"
}

const dateTime = {
    type: "string",
    format: "date-time"
}

const nullableDateTime = {
    ...dateTime,
    nullable: true
}

const nullableId = {
    ...id,
    nullable: true
}

const timestamps = {
    createdAt: dateTime,
    updatedAt: dateTime
}


// ==================== SCHEMA HELPERS ====================

const enumOf = (...values) => ({
    type: "string",
    enum: values.flat()
})


const schemaRef = name => ({
    $ref: `#/components/schemas/${name}`
})


const arrayOf = items => ({

    type: "array",

    items: typeof items === "string"
        ? schemaRef(items)
        : items
})


const object = (
    properties,
    required = [],
    closed = false
) => ({

    type: "object",

    properties,

    ...(required.length > 0
        ? { required }
        : {}),

    ...(closed
        ? { additionalProperties: false }
        : {})
})


// ==================== PATH PARAMETERS ====================

const pathId = (
    name = "id",
    description = "Resource identifier"
) => ({

    name,

    in: "path",

    required: true,

    description,

    schema: id
})


// ==================== QUERY PARAMETERS ====================

// Supports both:
// queryParameter(name, description, schema)
// queryParameter(name, schema, description)

const queryParameter = (
    name,
    second,
    third
) => {

    let schema
    let description

    if (typeof second === "string") {

        description = second

        schema = third || {
            type: "string"
        }

    } else {

        schema = second || {
            type: "string"
        }

        description = typeof third === "string"
            ? third
            : ""
    }

    return {

        name,

        in: "query",

        required: false,

        description,

        schema
    }
}


// ==================== PAGINATION ====================

const pagination = (
    totalField = "totalItems"
) => object({

    currentPage: {
        type: "integer",
        minimum: 1
    },

    limit: {
        type: "integer",
        minimum: 1
    },

    [totalField]: integer,

    totalPages: integer,

    hasNextPage: bool,

    hasPreviousPage: bool

}, [

    "currentPage",
    "limit",
    totalField,
    "totalPages",
    "hasNextPage",
    "hasPreviousPage"
])


// ==================== RESPONSE REFERENCE ====================

const responseRef = name => ({
    $ref: `#/components/responses/${name}`
})


// ==================== SUCCESS RESPONSE ====================

const successResponse = (
    description,
    properties,
    message = false
) => {

    const responseProperties = {

        success: {
            type: "boolean",
            example: true
        },

        ...(message
            ? { message: string }
            : {}),

        ...properties
    }

    return {

        description,

        content: {

            "application/json": {

                schema: object(

                    responseProperties,

                    Object.keys(
                        responseProperties
                    )
                )
            }
        }
    }
}


// ==================== OPERATION BUILDER ====================

const operation = (

    tag,

    roles,

    operationId,

    summary,

    properties = {},

    options = {}

) => {

    const status =

        options.status ??

        options.statusCode ??

        options.successStatus ??

        (
            operationId === "recordGPSLocation" ||

            (
                tag === "Routing" &&
                /^generate/i.test(operationId)
            )

                ? 201
                : 200
        )


    const parameters =

        options.parameters ||

        options.params ||

        []


    // ==================== RESPONSES ====================

    const responses = {

        [status]: successResponse(

            options.responseDescription ||

            options.successDescription ||

            "Successful response",

            properties,

            options.message === true
        ),

        400: responseRef("BadRequest"),

        401: responseRef("Unauthorized"),

        403: responseRef("Forbidden"),

        404: responseRef("NotFound"),

        409: responseRef("Conflict"),

        429: responseRef("RateLimited"),

        500: responseRef("InternalError"),

        503: responseRef("ServiceUnavailable")
    }


    // ==================== OPERATION ====================

    const result = {

        tags: [tag],

        operationId,

        summary,

        security: [

            {
                bearerAuth: []
            }
        ],

        "x-roles": Array.isArray(roles)
            ? roles
            : [roles],

        responses
    }


    // ==================== DESCRIPTION ====================

    if (options.description) {

        result.description =
            options.description
    }


    // ==================== PARAMETERS ====================

    if (parameters.length > 0) {

        result.parameters =
            parameters
    }


    // ==================== REQUEST BODY ====================

    let requestBody =

        options.body ||

        options.bodySchema ||

        options.requestSchema ||

        options.requestBody


    if (!requestBody) {

        if (
            operationId === "recordGPSLocation"
        ) {

            requestBody =
                schemaRef("RecordGPSRequest")

        } else if (

            tag === "Routing" &&

            /^generate/i.test(operationId)

        ) {

            requestBody =
                schemaRef("GenerateRouteRequest")
        }
    }


    if (requestBody) {

        if (requestBody.content) {

            result.requestBody =
                requestBody

        } else {

            result.requestBody = {

                required:
                    options.bodyRequired !== false,

                content: {

                    "application/json": {

                        schema:

                            typeof requestBody === "string"

                                ? schemaRef(requestBody)

                                : requestBody
                    }
                }
            }
        }

        result.responses[413] =
            responseRef("PayloadTooLarge")

        result.responses[415] =
            responseRef("UnsupportedMediaType")
    }


    // ==================== EXTRA RESPONSES ====================

    if (options.extraResponses) {

        Object.assign(

            result.responses,

            options.extraResponses
        )
    }


    if (options.responses) {

        Object.assign(

            result.responses,

            options.responses
        )
    }


    return result
}


// ==================== EXPORTS ====================

module.exports = {

    ADMIN,
    OPERATIONS,
    DRIVER,
    CUSTOMER,
    SUPER_ADMIN,

    id,
    string,
    bool,
    number,
    integer,
    date,
    dateTime,
    nullableDateTime,
    nullableId,
    timestamps,

    enumOf,
    schemaRef,
    arrayOf,
    object,

    pathId,
    queryParameter,

    pagination,

    responseRef,
    successResponse,

    operation
}
