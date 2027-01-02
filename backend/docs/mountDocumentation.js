const helmet = require("helmet")

const openApiDocument = require("./openapi")

const {
    isLocalDocumentationRequest
} = require("../utils/requestOriginUtils")

const mountDocumentation = (app, security) => {

    if (security.nodeEnv !== "development") {
        return false
    }

    const swaggerUi = require("swagger-ui-express")

    const localOnly = (req, res, next) => {

        res.setHeader(
            "Cache-Control",
            "no-store"
        )

        res.setHeader(
            "X-Robots-Tag",
            "noindex, nofollow"
        )

        if (!isLocalDocumentationRequest(
            req,
            security.port
        )) {

            return res.status(404).json({
                success: false,
                message: "API endpoint not found",
                requestId: req.requestId || null
            })
        }

        if (!["GET", "HEAD"].includes(req.method)) {

            res.setHeader("Allow", "GET, HEAD")

            return res.status(405).json({
                success: false,
                message: "Method not allowed",
                requestId: req.requestId || null
            })
        }

        next()
    }

    const documentationCsp =
        helmet.contentSecurityPolicy({

            directives: {
                defaultSrc: ["'self'"],
                scriptSrc: ["'self'"],
                styleSrc: [
                    "'self'",
                    "'unsafe-inline'"
                ],
                imgSrc: ["'self'", "data:"],
                fontSrc: ["'self'", "data:"],
                connectSrc: ["'self'"],
                objectSrc: ["'none'"],
                frameAncestors: ["'none'"],
                upgradeInsecureRequests: null
            }
        })

    app.get(
        "/openapi.json",
        localOnly,
        (req, res) => {
            res.status(200).json(openApiDocument)
        }
    )

    const options = {

        customSiteTitle:
            "FleetOS API Documentation",

        explorer: false,

        swaggerOptions: {

            url: "/openapi.json",

            validatorUrl: null,

            queryConfigEnabled: false,

            persistAuthorization: false,

            displayRequestDuration: true,

            deepLinking: true,

            docExpansion: "none",

            filter: true,

            withCredentials: true,

            tryItOutEnabled: false,

            supportedSubmitMethods: [
                "get",
                "post",
                "patch"
            ]
        }
    }

    app.use(
        "/docs",
        localOnly,
        documentationCsp,
        swaggerUi.serve,
        swaggerUi.setup(null, options)
    )

    return true
}

module.exports = {
    mountDocumentation,
    isLocalDocumentationRequest
}