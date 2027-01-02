const schemaRef = name => ({
    $ref: `#/components/schemas/${name}`
})

const jsonResponse = (description, schema) => ({
    description,
    content: {
        "application/json": {
            schema: typeof schema === "string"
                ? schemaRef(schema)
                : schema
        }
    }
})

const requestBody = name => ({
    required: true,
    content: {
        "application/json": {
            schema: schemaRef(name)
        }
    }
})

const errorNames = {
    400: "BadRequest",
    401: "Unauthorized",
    403: "Forbidden",
    404: "NotFound",
    409: "Conflict",
    413: "PayloadTooLarge",
    415: "UnsupportedMediaType",
    429: "RateLimited",
    500: "InternalError",
    503: "ServiceUnavailable"
}

const errorResponses = (codes = []) => {

    const result = {}

    for (const code of new Set([
        ...codes,
        429,
        500,
        503
    ])) {
        result[code] = {
            $ref: `#/components/responses/${errorNames[code]}`
        }
    }

    return result
}

const pathId = (name = "id", description = "Resource ID") => ({
    name,
    in: "path",
    required: true,
    description,
    schema: schemaRef("ObjectId")
})

const queryParameter = (name, description, schema) => ({
    name,
    in: "query",
    required: false,
    description,
    schema
})

const successSchema = properties => ({
    type: "object",
    required: ["success", ...Object.keys(properties)],
    properties: {
        success: {
            type: "boolean",
            example: true
        },
        ...properties
    }
})

const bearerSecurity = [{ bearerAuth: [] }]

const refreshSecurity = [{ refreshCookie: [] }]

module.exports = {
    schemaRef,
    jsonResponse,
    requestBody,
    errorResponses,
    pathId,
    queryParameter,
    successSchema,
    bearerSecurity,
    refreshSecurity
}