const { TextDecoder } = require("node:util")

const createError = require("../utils/createError")

// ==================== REQUEST LIMITS ====================

const LIMITS = Object.freeze({

    maxPathBytes: 2048,

    maxQueryBytes: 8192,

    maxQueryParameters: 100,

    maxFormParameters: 100,

    maxQueryValueBytes: 2048,

    maxStringBytes: 16384,

    maxObjectKeys: 100,

    maxArrayLength: 256,

    maxDepth: 12,

    maxNodes: 5000

})

// ==================== UNSAFE FIELD NAMES ====================

const unsafeKeys = new Set([

    "__proto__",

    "constructor",

    "prototype",

    ...Object.getOwnPropertyNames(Object.prototype)

])

const validateFieldName = key => {

    if (

        typeof key !== "string" ||

        unsafeKeys.has(key) ||

        !/^[A-Za-z_][A-Za-z0-9_]{0,63}$/.test(key)

    ) {

        throw createError(

            "Unsafe request field name",

            400

        )
    }
}

// ==================== VALIDATE STRING ====================

const validateString = (

    value,

    maximumBytes = LIMITS.maxStringBytes

) => {

    if (

        Buffer.byteLength(value, "utf8") >

        maximumBytes

    ) {

        throw createError(

            "Request field value is too long",

            400

        )
    }

    // Allow ordinary spaces, tabs and line breaks.
    // Reject other ASCII control characters.

    if (

        /[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/.test(value)

    ) {

        throw createError(

            "Invalid control characters in request",

            400

        )
    }
}

// ==================== DECODE URL COMPONENT ====================

const decodeComponent = value => {

    try {

        return decodeURIComponent(

            value.replace(/\+/g, " ")

        )

    } catch {

        throw createError(

            "Malformed URL encoding",

            400

        )
    }
}

// ==================== PARSE FLAT PARAMETERS ====================

const parseFlatParameters = (

    raw,

    {

        maxParameters = LIMITS.maxQueryParameters,

        maxValueBytes = LIMITS.maxQueryValueBytes,

        isQuery = true

    } = {}

) => {

    const result = Object.create(null)

    if (raw === "") {

        return result
    }

    const pairs = raw.split("&")

    if (pairs.length > maxParameters) {

        throw createError(

            "Too many request parameters",

            isQuery ? 400 : 413

        )
    }

    for (const pair of pairs) {

        const separator = pair.indexOf("=")

        const rawKey =

            separator === -1

                ? pair

                : pair.slice(0, separator)

        const rawValue =

            separator === -1

                ? ""

                : pair.slice(separator + 1)

        const key = decodeComponent(rawKey)

        const value = decodeComponent(rawValue)

        validateFieldName(key)

        if (Object.hasOwn(result, key)) {

            throw createError(

                "Duplicate request parameter",

                400

            )
        }

        validateString(value, maxValueBytes)

        if (

            isQuery &&

            /[\x00-\x1F\x7F]/.test(value)

        ) {

            throw createError(

                "Invalid query parameter value",

                400

            )
        }

        result[key] = value
    }

    return result
}

// ==================== VALIDATE REQUEST TARGET ====================

const validateRequestTarget = (req, res, next) => {

    try {

        const target = req.originalUrl || req.url

        const separator = target.indexOf("?")

        const path =

            separator === -1

                ? target

                : target.slice(0, separator)

        const rawQuery =

            separator === -1

                ? ""

                : target.slice(separator + 1)

        // ==================== PATH SIZE ====================

        if (

            Buffer.byteLength(path, "utf8") >

            LIMITS.maxPathBytes

        ) {

            throw createError(

                "Request path is too long",

                414

            )
        }

        let decodedPath

        try {

            decodedPath = decodeURIComponent(path)

        } catch {

            throw createError(

                "Malformed request path",

                400

            )
        }

        if (/[\x00-\x1F\x7F]/.test(decodedPath)) {

            throw createError(

                "Invalid request path",

                400

            )
        }

        // ==================== QUERY SIZE ====================

        if (

            Buffer.byteLength(rawQuery, "utf8") >

            LIMITS.maxQueryBytes

        ) {

            throw createError(

                "Query string is too long",

                414

            )
        }

        // Validate before Express parses the query.
        // Do not modify req.query in Express 5.

        parseFlatParameters(rawQuery)

        // ==================== CONTENT TYPE ====================

        const hasBody =

            req.headers["transfer-encoding"] !== undefined ||

            Number(req.headers["content-length"] || 0) > 0

        if (hasBody) {

            if (["GET", "HEAD"].includes(req.method)) {

                throw createError(

                    "Request body is not allowed for this method",

                    400

                )
            }

            if (

                !req.is([

                    "application/json",

                    "application/x-www-form-urlencoded"

                ])

            ) {

                throw createError(

                    "Unsupported request content type",

                    415

                )
            }
        }

        return next()

    } catch (error) {

        return next(error)
    }
}

// ==================== DEEP BODY VALIDATION ====================

const validateBodyStructure = body => {

    if (

        body === null ||

        typeof body !== "object" ||

        Array.isArray(body)

    ) {

        throw createError(

            "Request body must be an object",

            400

        )
    }

    let nodeCount = 0

    const inspect = (value, depth) => {

        nodeCount++

        if (nodeCount > LIMITS.maxNodes) {

            throw createError(

                "Request body contains too many values",

                400

            )
        }

        if (depth > LIMITS.maxDepth) {

            throw createError(

                "Request body nesting is too deep",

                400

            )
        }

        if (value === null) {

            return
        }

        if (typeof value === "string") {

            validateString(value)

            return
        }

        if (typeof value === "number") {

            if (!Number.isFinite(value)) {

                throw createError(

                    "Invalid numeric request value",

                    400

                )
            }

            return
        }

        if (typeof value === "boolean") {

            return
        }

        if (Array.isArray(value)) {

            if (value.length > LIMITS.maxArrayLength) {

                throw createError(

                    "Request array is too large",

                    400

                )
            }

            for (const item of value) {

                inspect(item, depth + 1)
            }

            return
        }

        if (typeof value !== "object") {

            throw createError(

                "Unsupported request value",

                400

            )
        }

        const prototype = Object.getPrototypeOf(value)

        if (

            prototype !== Object.prototype &&

            prototype !== null

        ) {

            throw createError(

                "Invalid request object",

                400

            )
        }

        const keys = Object.keys(value)

        if (keys.length > LIMITS.maxObjectKeys) {

            throw createError(

                "Request object contains too many fields",

                400

            )
        }

        for (const key of keys) {

            validateFieldName(key)

            inspect(value[key], depth + 1)
        }
    }

    inspect(body, 0)

    return body
}

// ==================== BODY PROTECTION MIDDLEWARE ====================

const validateRequestBody = (req, res, next) => {

    try {

        // Empty bodies remain supported for requests
        // such as token refresh and logout.

        if (req.body === undefined) {

            return next()
        }

        // Parse flat form parameters ourselves so unsafe
        // or duplicate keys cannot be silently discarded.

        if (Buffer.isBuffer(req.body)) {

            let rawForm

            try {

                rawForm = new TextDecoder(

                    "utf-8",

                    { fatal: true }

                ).decode(req.body)

            } catch {

                throw createError(

                    "Invalid form body encoding",

                    400

                )
            }

            req.body = parseFlatParameters(rawForm, {

                maxParameters: LIMITS.maxFormParameters,

                maxValueBytes: LIMITS.maxStringBytes,

                isQuery: false

            })
        }

        validateBodyStructure(req.body)

        return next()

    } catch (error) {

        return next(error)
    }
}

module.exports = {

    LIMITS,

    validateFieldName,

    parseFlatParameters,

    validateBodyStructure,

    validateRequestTarget,

    validateRequestBody

}