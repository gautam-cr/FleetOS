// ==================== SENSITIVE FIELD DEFINITIONS ====================

const SENSITIVE_FIELDS = new Set([

    "password",
    "passwordhash",
    "hashedpassword",
    "currentpassword",
    "newpassword",
    "oldpassword",
    "confirmpassword",

    "token",
    "tokenhash",
    "tokenid",
    "rawtoken",
    "accesstoken",
    "refreshtoken",
    "refreshtokenhash",
    "refreshtokenid",
    "sessiontoken",
    "passwordresettoken",
    "resetpasswordtoken",
    "verificationtoken",

    "authorization",
    "cookie",
    "cookies",
    "setcookie",
    "credentials",

    "accesstokensecret",
    "refreshtokensecret",
    "jwtsecret",
    "secret",
    "apikey",
    "apisecret",
    "clientsecret",
    "privatekey",
    "signingkey",
    "encryptionkey",
    "secretaccesskey",

    "connectionstring",
    "databaseconnectionstring",
    "databaseurl",
    "mongouri",
    "mongodburi",
    "mongourl",

    "clientiphash",
    "errorstack",
    "stacktrace",
    "stack"
])


// ==================== FIELD NORMALIZATION ====================

const normalizeFieldName = field => {

    return String(field)

        .replace(/[^a-zA-Z0-9]/g, "")

        .toLowerCase()
}


// ==================== FIELD CLASSIFICATION ====================

const isSensitiveField = field => {

    return SENSITIVE_FIELDS.has(

        normalizeFieldName(field)
    )
}


// ==================== MONGOOSE SERIALIZATION ====================

const stripSensitiveDocumentFields = (
    document,
    result
) => {

    for (const key of Object.keys(result)) {

        if (isSensitiveField(key)) {

            delete result[key]
        }
    }

    return result
}


// ==================== SAFE JSON RESPONSE ====================

const sanitizeResponse = (
    data,
    options = {}
) => {

    const allowAccessToken =
        options.allowAccessToken === true

    let root

    let firstCall = true

    const serialized = JSON.stringify(

        data,

        function (key, value) {

            // Identify the root serialized object.

            if (firstCall) {

                firstCall = false

                root = value

                return value
            }

            if (!isSensitiveField(key)) {

                return value
            }

            // Only allow the exact top-level accessToken
            // field in an approved authentication response.

            const permittedAccessToken =

                allowAccessToken &&

                key === "accessToken" &&

                this === root &&

                typeof value === "string" &&

                /^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/
                    .test(value)

            if (permittedAccessToken) {

                return value
            }

            return undefined
        }
    )

    if (serialized === undefined) {

        return undefined
    }

    return JSON.parse(serialized)
}


// ==================== EXPORTS ====================

module.exports = {

    isSensitiveField,

    stripSensitiveDocumentFields,

    sanitizeResponse
}