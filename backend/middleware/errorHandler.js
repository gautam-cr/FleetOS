const { STATUS_CODES } = require("node:http")

const errorTypes = {

    400: " Validation failed",

    401: " UnAuthorized ",

    403: " Forbidden Error",

    404: " Not Found",

    409: "conflict",

    413: "Payload Too Large",

    415: "Unsupported Media Type",

    422: "Validation failed",

    429: "Too Many Requests",

    500: " server Error",

    503: "Service Unavailable"
}

const parserErrors = {

    "entity.parse.failed": {
        statusCode: 400,
        message: "Invalid request body"
    },

    "entity.too.large": {
        statusCode: 413,
        message: "Request body is too large"
    },

    "parameters.too.many": {
        statusCode: 413,
        message: "Too many request parameters"
    },

    "encoding.unsupported": {
        statusCode: 415,
        message: "Unsupported request encoding"
    },

    "charset.unsupported": {
        statusCode: 415,
        message: "Unsupported character encoding"
    },

    "request.aborted": {
        statusCode: 400,
        message: "Request was aborted"
    },

    "request.size.invalid": {
        statusCode: 400,
        message: "Invalid request size"
    }
}

// ==================== ERROR CLASSIFICATION ====================

const classifyError = (err) => {

    if (err && Object.hasOwn(parserErrors, err.type)) {

        return parserErrors[err.type]
    }

    // MongoDB duplicate key

    if (err?.code === 11000) {

        return {
            statusCode: 409,
            message: "A record with these details already exists"
        }
    }

    // Mongoose validation

    if (err?.name === "ValidationError") {

        return {
            statusCode: 400,
            message: "Database validation failed"
        }
    }

    if (err?.name === "CastError") {

        return {
            statusCode: 400,
            message: "Invalid field value"
        }
    }

    // Existing application errors

    const candidate =
        err?.statusCode ?? err?.status

    const statusCode =

        Number.isInteger(candidate) &&
        candidate >= 400 &&
        candidate <= 599

            ? candidate

            : 500

    // Never expose internal server error details

    if (statusCode >= 500) {

        return {

            statusCode,

            message:
                statusCode === 503
                    ? "Service temporarily unavailable"
                    : "An internal server error occurred"
        }
    }

    // Preserve existing application validation messages

    return {

        statusCode,

        message:

            err?.expose !== false &&
            typeof err?.message === "string" &&
            err.message.trim()

                ? err.message

                : STATUS_CODES[statusCode] ||
                  "Request failed"
    }
}

// ==================== ERROR HANDLER ====================

const errorHandler = (err, req, res, next) => {

    if (res.headersSent) {

        return next(err)
    }

    const {
        statusCode,
        message
    } = classifyError(err)

    if (statusCode >= 500) {

        console.error("FleetOS request error", {

            requestId: req.requestId || null,

            statusCode

        })
    }

    res.set("Cache-Control", "no-store")

    return res.status(statusCode).json({

        success: false,

        type:
            errorTypes[statusCode] ||
            STATUS_CODES[statusCode] ||
            "Request Error",

        message,

        requestId: req.requestId || null

    })
}

module.exports = errorHandler