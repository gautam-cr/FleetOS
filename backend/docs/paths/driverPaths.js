module.exports = {
    "schemas": {
        "FleetDriver": {
            "type": "object",
            "properties": {
                "userId": {
                    "oneOf": [
                        {
                            "type": "string",
                            "pattern": "^[a-fA-F0-9]{24}$"
                        },
                        {
                            "$ref": "#/components/schemas/FleetEmployee"
                        }
                    ]
                },
                "licenseNumber": {
                    "type": "string"
                },
                "licenseExpiry": {
                    "type": "string",
                    "format": "date-time"
                },
                "licenseCategories": {
                    "type": "array",
                    "items": {
                        "type": "string"
                    },
                    "minItems": 1,
                    "maxItems": 10
                },
                "joiningDate": {
                    "type": "string",
                    "format": "date-time"
                },
                "_id": {
                    "type": "string",
                    "pattern": "^[a-fA-F0-9]{24}$"
                },
                "companyId": {
                    "type": "string",
                    "pattern": "^[a-fA-F0-9]{24}$"
                },
                "availabilityStatus": {
                    "type": "string",
                    "enum": [
                        "available",
                        "assigned",
                        "on_trip",
                        "off_duty",
                        "unavailable"
                    ]
                }
            }
        },
        "FleetLicenseStatus": {
            "type": "object",
            "properties": {
                "status": {
                    "type": "string",
                    "enum": [
                        "valid",
                        "expired",
                        "expiring_soon"
                    ]
                },
                "daysRemaining": {
                    "type": "integer"
                },
                "isValid": {
                    "type": "boolean"
                }
            }
        }
    },
    "paths": {
        "/api/drivers": {
            "post": {
                "tags": [
                    "Drivers"
                ],
                "operationId": "createDriver",
                "summary": "Create driver profile",
                "security": [
                    {
                        "bearerAuth": []
                    }
                ],
                "x-roles": [
                    "company_admin"
                ],
                "responses": {
                    "201": {
                        "description": "Successful response",
                        "content": {
                            "application/json": {
                                "schema": {
                                    "type": "object",
                                    "properties": {
                                        "success": {
                                            "type": "boolean",
                                            "example": true
                                        },
                                        "message": {
                                            "type": "string"
                                        },
                                        "driver": {
                                            "$ref": "#/components/schemas/FleetDriver"
                                        }
                                    },
                                    "required": [
                                        "success"
                                    ]
                                }
                            }
                        }
                    },
                    "400": {
                        "$ref": "#/components/responses/BadRequest"
                    },
                    "401": {
                        "$ref": "#/components/responses/Unauthorized"
                    },
                    "403": {
                        "$ref": "#/components/responses/Forbidden"
                    },
                    "404": {
                        "$ref": "#/components/responses/NotFound"
                    },
                    "409": {
                        "$ref": "#/components/responses/Conflict"
                    },
                    "413": {
                        "$ref": "#/components/responses/PayloadTooLarge"
                    },
                    "415": {
                        "$ref": "#/components/responses/UnsupportedMediaType"
                    },
                    "429": {
                        "$ref": "#/components/responses/RateLimited"
                    },
                    "500": {
                        "$ref": "#/components/responses/InternalError"
                    },
                    "503": {
                        "$ref": "#/components/responses/ServiceUnavailable"
                    }
                },
                "requestBody": {
                    "required": true,
                    "content": {
                        "application/json": {
                            "schema": {
                                "type": "object",
                                "properties": {
                                    "userId": {
                                        "type": "string",
                                        "pattern": "^[a-fA-F0-9]{24}$"
                                    },
                                    "licenseNumber": {
                                        "type": "string"
                                    },
                                    "licenseExpiry": {
                                        "type": "string",
                                        "format": "date"
                                    },
                                    "licenseCategories": {
                                        "type": "array",
                                        "items": {
                                            "type": "string"
                                        },
                                        "minItems": 1,
                                        "maxItems": 10
                                    },
                                    "joiningDate": {
                                        "type": "string",
                                        "format": "date"
                                    }
                                },
                                "required": [
                                    "userId",
                                    "licenseNumber",
                                    "licenseExpiry",
                                    "licenseCategories",
                                    "joiningDate"
                                ],
                                "additionalProperties": false
                            }
                        }
                    }
                }
            },
            "get": {
                "tags": [
                    "Drivers"
                ],
                "operationId": "getAllDrivers",
                "summary": "List company drivers",
                "security": [
                    {
                        "bearerAuth": []
                    }
                ],
                "x-roles": [
                    "company_admin",
                    "dispatcher"
                ],
                "parameters": [
                    {
                        "name": "search",
                        "in": "query",
                        "required": false,
                        "schema": {
                            "type": "string"
                        }
                    },
                    {
                        "name": "page",
                        "in": "query",
                        "required": false,
                        "schema": {
                            "type": "integer",
                            "minimum": 1,
                            "maximum": 10000,
                            "default": 1
                        }
                    },
                    {
                        "name": "limit",
                        "in": "query",
                        "required": false,
                        "schema": {
                            "type": "integer",
                            "minimum": 1,
                            "maximum": 100,
                            "default": 10
                        }
                    },
                    {
                        "name": "availabilityStatus",
                        "in": "query",
                        "required": false,
                        "schema": {
                            "type": "string",
                            "enum": [
                                "available",
                                "assigned",
                                "on_trip",
                                "off_duty",
                                "unavailable"
                            ]
                        }
                    },
                    {
                        "name": "licenseStatus",
                        "in": "query",
                        "required": false,
                        "schema": {
                            "type": "string",
                            "enum": [
                                "valid",
                                "expired",
                                "expiring_soon"
                            ]
                        }
                    },
                    {
                        "name": "isActive",
                        "in": "query",
                        "required": false,
                        "schema": {
                            "type": "boolean"
                        }
                    },
                    {
                        "name": "sort",
                        "in": "query",
                        "required": false,
                        "schema": {
                            "type": "string",
                            "enum": [
                                "newest",
                                "oldest",
                                "name_asc",
                                "name_desc",
                                "expiry_asc",
                                "expiry_desc"
                            ]
                        }
                    }
                ],
                "responses": {
                    "200": {
                        "description": "Successful response",
                        "content": {
                            "application/json": {
                                "schema": {
                                    "type": "object",
                                    "properties": {
                                        "success": {
                                            "type": "boolean",
                                            "example": true
                                        },
                                        "count": {
                                            "type": "integer",
                                            "minimum": 0
                                        },
                                        "drivers": {
                                            "type": "array",
                                            "items": {
                                                "$ref": "#/components/schemas/FleetDriver"
                                            }
                                        },
                                        "pagination": {
                                            "type": "object",
                                            "properties": {
                                                "currentPage": {
                                                    "type": "integer",
                                                    "minimum": 0
                                                },
                                                "limit": {
                                                    "type": "integer",
                                                    "minimum": 0
                                                },
                                                "totalDrivers": {
                                                    "type": "integer",
                                                    "minimum": 0
                                                },
                                                "totalPages": {
                                                    "type": "integer",
                                                    "minimum": 0
                                                },
                                                "hasNextPage": {
                                                    "type": "boolean"
                                                },
                                                "hasPreviousPage": {
                                                    "type": "boolean"
                                                }
                                            }
                                        }
                                    },
                                    "required": [
                                        "success"
                                    ]
                                }
                            }
                        }
                    },
                    "400": {
                        "$ref": "#/components/responses/BadRequest"
                    },
                    "401": {
                        "$ref": "#/components/responses/Unauthorized"
                    },
                    "403": {
                        "$ref": "#/components/responses/Forbidden"
                    },
                    "404": {
                        "$ref": "#/components/responses/NotFound"
                    },
                    "409": {
                        "$ref": "#/components/responses/Conflict"
                    },
                    "429": {
                        "$ref": "#/components/responses/RateLimited"
                    },
                    "500": {
                        "$ref": "#/components/responses/InternalError"
                    },
                    "503": {
                        "$ref": "#/components/responses/ServiceUnavailable"
                    }
                }
            }
        },
        "/api/drivers/me": {
            "get": {
                "tags": [
                    "Drivers"
                ],
                "operationId": "getOwnDriverProfile",
                "summary": "Get own driver profile",
                "security": [
                    {
                        "bearerAuth": []
                    }
                ],
                "x-roles": [
                    "driver"
                ],
                "responses": {
                    "200": {
                        "description": "Successful response",
                        "content": {
                            "application/json": {
                                "schema": {
                                    "type": "object",
                                    "properties": {
                                        "success": {
                                            "type": "boolean",
                                            "example": true
                                        },
                                        "driver": {
                                            "$ref": "#/components/schemas/FleetDriver"
                                        },
                                        "licenseStatus": {
                                            "$ref": "#/components/schemas/FleetLicenseStatus"
                                        }
                                    },
                                    "required": [
                                        "success"
                                    ]
                                }
                            }
                        }
                    },
                    "400": {
                        "$ref": "#/components/responses/BadRequest"
                    },
                    "401": {
                        "$ref": "#/components/responses/Unauthorized"
                    },
                    "403": {
                        "$ref": "#/components/responses/Forbidden"
                    },
                    "404": {
                        "$ref": "#/components/responses/NotFound"
                    },
                    "409": {
                        "$ref": "#/components/responses/Conflict"
                    },
                    "429": {
                        "$ref": "#/components/responses/RateLimited"
                    },
                    "500": {
                        "$ref": "#/components/responses/InternalError"
                    },
                    "503": {
                        "$ref": "#/components/responses/ServiceUnavailable"
                    }
                }
            }
        },
        "/api/drivers/me/availability": {
            "patch": {
                "tags": [
                    "Drivers"
                ],
                "operationId": "updateOwnDriverAvailability",
                "summary": "Update own availability",
                "security": [
                    {
                        "bearerAuth": []
                    }
                ],
                "x-roles": [
                    "driver"
                ],
                "responses": {
                    "200": {
                        "description": "Successful response",
                        "content": {
                            "application/json": {
                                "schema": {
                                    "type": "object",
                                    "properties": {
                                        "success": {
                                            "type": "boolean",
                                            "example": true
                                        },
                                        "message": {
                                            "type": "string"
                                        },
                                        "driver": {
                                            "$ref": "#/components/schemas/FleetDriver"
                                        }
                                    },
                                    "required": [
                                        "success"
                                    ]
                                }
                            }
                        }
                    },
                    "400": {
                        "$ref": "#/components/responses/BadRequest"
                    },
                    "401": {
                        "$ref": "#/components/responses/Unauthorized"
                    },
                    "403": {
                        "$ref": "#/components/responses/Forbidden"
                    },
                    "404": {
                        "$ref": "#/components/responses/NotFound"
                    },
                    "409": {
                        "$ref": "#/components/responses/Conflict"
                    },
                    "413": {
                        "$ref": "#/components/responses/PayloadTooLarge"
                    },
                    "415": {
                        "$ref": "#/components/responses/UnsupportedMediaType"
                    },
                    "429": {
                        "$ref": "#/components/responses/RateLimited"
                    },
                    "500": {
                        "$ref": "#/components/responses/InternalError"
                    },
                    "503": {
                        "$ref": "#/components/responses/ServiceUnavailable"
                    }
                },
                "requestBody": {
                    "required": true,
                    "content": {
                        "application/json": {
                            "schema": {
                                "type": "object",
                                "properties": {
                                    "availabilityStatus": {
                                        "type": "string",
                                        "enum": [
                                            "available",
                                            "off_duty",
                                            "unavailable"
                                        ]
                                    }
                                },
                                "required": [
                                    "availabilityStatus"
                                ],
                                "additionalProperties": false
                            }
                        }
                    }
                }
            }
        },
        "/api/drivers/{id}/license": {
            "get": {
                "tags": [
                    "Drivers"
                ],
                "operationId": "getDriverLicense",
                "summary": "Get driver license",
                "security": [
                    {
                        "bearerAuth": []
                    }
                ],
                "x-roles": [
                    "company_admin",
                    "dispatcher"
                ],
                "parameters": [
                    {
                        "name": "id",
                        "in": "path",
                        "required": true,
                        "schema": {
                            "type": "string",
                            "pattern": "^[a-fA-F0-9]{24}$"
                        }
                    }
                ],
                "responses": {
                    "200": {
                        "description": "Successful response",
                        "content": {
                            "application/json": {
                                "schema": {
                                    "type": "object",
                                    "properties": {
                                        "success": {
                                            "type": "boolean",
                                            "example": true
                                        },
                                        "license": {
                                            "type": "object",
                                            "properties": {
                                                "driverId": {
                                                    "type": "string",
                                                    "pattern": "^[a-fA-F0-9]{24}$"
                                                },
                                                "licenseNumber": {
                                                    "type": "string"
                                                },
                                                "licenseExpiry": {
                                                    "type": "string",
                                                    "format": "date-time"
                                                },
                                                "licenseCategories": {
                                                    "type": "array",
                                                    "items": {
                                                        "type": "string"
                                                    }
                                                },
                                                "licenseStatus": {
                                                    "$ref": "#/components/schemas/FleetLicenseStatus"
                                                }
                                            }
                                        }
                                    },
                                    "required": [
                                        "success"
                                    ]
                                }
                            }
                        }
                    },
                    "400": {
                        "$ref": "#/components/responses/BadRequest"
                    },
                    "401": {
                        "$ref": "#/components/responses/Unauthorized"
                    },
                    "403": {
                        "$ref": "#/components/responses/Forbidden"
                    },
                    "404": {
                        "$ref": "#/components/responses/NotFound"
                    },
                    "409": {
                        "$ref": "#/components/responses/Conflict"
                    },
                    "429": {
                        "$ref": "#/components/responses/RateLimited"
                    },
                    "500": {
                        "$ref": "#/components/responses/InternalError"
                    },
                    "503": {
                        "$ref": "#/components/responses/ServiceUnavailable"
                    }
                }
            },
            "patch": {
                "tags": [
                    "Drivers"
                ],
                "operationId": "updateDriverLicense",
                "summary": "Update driver license",
                "security": [
                    {
                        "bearerAuth": []
                    }
                ],
                "x-roles": [
                    "company_admin"
                ],
                "parameters": [
                    {
                        "name": "id",
                        "in": "path",
                        "required": true,
                        "schema": {
                            "type": "string",
                            "pattern": "^[a-fA-F0-9]{24}$"
                        }
                    }
                ],
                "responses": {
                    "200": {
                        "description": "Successful response",
                        "content": {
                            "application/json": {
                                "schema": {
                                    "type": "object",
                                    "properties": {
                                        "success": {
                                            "type": "boolean",
                                            "example": true
                                        },
                                        "message": {
                                            "type": "string"
                                        },
                                        "driver": {
                                            "$ref": "#/components/schemas/FleetDriver"
                                        },
                                        "licenseStatus": {
                                            "$ref": "#/components/schemas/FleetLicenseStatus"
                                        }
                                    },
                                    "required": [
                                        "success"
                                    ]
                                }
                            }
                        }
                    },
                    "400": {
                        "$ref": "#/components/responses/BadRequest"
                    },
                    "401": {
                        "$ref": "#/components/responses/Unauthorized"
                    },
                    "403": {
                        "$ref": "#/components/responses/Forbidden"
                    },
                    "404": {
                        "$ref": "#/components/responses/NotFound"
                    },
                    "409": {
                        "$ref": "#/components/responses/Conflict"
                    },
                    "413": {
                        "$ref": "#/components/responses/PayloadTooLarge"
                    },
                    "415": {
                        "$ref": "#/components/responses/UnsupportedMediaType"
                    },
                    "429": {
                        "$ref": "#/components/responses/RateLimited"
                    },
                    "500": {
                        "$ref": "#/components/responses/InternalError"
                    },
                    "503": {
                        "$ref": "#/components/responses/ServiceUnavailable"
                    }
                },
                "requestBody": {
                    "required": true,
                    "content": {
                        "application/json": {
                            "schema": {
                                "type": "object",
                                "properties": {
                                    "licenseNumber": {
                                        "type": "string"
                                    },
                                    "licenseExpiry": {
                                        "type": "string",
                                        "format": "date"
                                    }
                                },
                                "additionalProperties": false
                            }
                        }
                    }
                }
            }
        },
        "/api/drivers/{id}/availability": {
            "patch": {
                "tags": [
                    "Drivers"
                ],
                "operationId": "updateDriverAvailability",
                "summary": "Update driver availability",
                "security": [
                    {
                        "bearerAuth": []
                    }
                ],
                "x-roles": [
                    "company_admin",
                    "dispatcher"
                ],
                "parameters": [
                    {
                        "name": "id",
                        "in": "path",
                        "required": true,
                        "schema": {
                            "type": "string",
                            "pattern": "^[a-fA-F0-9]{24}$"
                        }
                    }
                ],
                "responses": {
                    "200": {
                        "description": "Successful response",
                        "content": {
                            "application/json": {
                                "schema": {
                                    "type": "object",
                                    "properties": {
                                        "success": {
                                            "type": "boolean",
                                            "example": true
                                        },
                                        "message": {
                                            "type": "string"
                                        },
                                        "driver": {
                                            "$ref": "#/components/schemas/FleetDriver"
                                        }
                                    },
                                    "required": [
                                        "success"
                                    ]
                                }
                            }
                        }
                    },
                    "400": {
                        "$ref": "#/components/responses/BadRequest"
                    },
                    "401": {
                        "$ref": "#/components/responses/Unauthorized"
                    },
                    "403": {
                        "$ref": "#/components/responses/Forbidden"
                    },
                    "404": {
                        "$ref": "#/components/responses/NotFound"
                    },
                    "409": {
                        "$ref": "#/components/responses/Conflict"
                    },
                    "413": {
                        "$ref": "#/components/responses/PayloadTooLarge"
                    },
                    "415": {
                        "$ref": "#/components/responses/UnsupportedMediaType"
                    },
                    "429": {
                        "$ref": "#/components/responses/RateLimited"
                    },
                    "500": {
                        "$ref": "#/components/responses/InternalError"
                    },
                    "503": {
                        "$ref": "#/components/responses/ServiceUnavailable"
                    }
                },
                "requestBody": {
                    "required": true,
                    "content": {
                        "application/json": {
                            "schema": {
                                "type": "object",
                                "properties": {
                                    "availabilityStatus": {
                                        "type": "string",
                                        "enum": [
                                            "available",
                                            "off_duty",
                                            "unavailable"
                                        ]
                                    }
                                },
                                "required": [
                                    "availabilityStatus"
                                ],
                                "additionalProperties": false
                            }
                        }
                    }
                }
            }
        },
        "/api/drivers/{id}": {
            "get": {
                "tags": [
                    "Drivers"
                ],
                "operationId": "getDriverById",
                "summary": "Get driver",
                "security": [
                    {
                        "bearerAuth": []
                    }
                ],
                "x-roles": [
                    "company_admin",
                    "dispatcher"
                ],
                "parameters": [
                    {
                        "name": "id",
                        "in": "path",
                        "required": true,
                        "schema": {
                            "type": "string",
                            "pattern": "^[a-fA-F0-9]{24}$"
                        }
                    }
                ],
                "responses": {
                    "200": {
                        "description": "Successful response",
                        "content": {
                            "application/json": {
                                "schema": {
                                    "type": "object",
                                    "properties": {
                                        "success": {
                                            "type": "boolean",
                                            "example": true
                                        },
                                        "driver": {
                                            "$ref": "#/components/schemas/FleetDriver"
                                        }
                                    },
                                    "required": [
                                        "success"
                                    ]
                                }
                            }
                        }
                    },
                    "400": {
                        "$ref": "#/components/responses/BadRequest"
                    },
                    "401": {
                        "$ref": "#/components/responses/Unauthorized"
                    },
                    "403": {
                        "$ref": "#/components/responses/Forbidden"
                    },
                    "404": {
                        "$ref": "#/components/responses/NotFound"
                    },
                    "409": {
                        "$ref": "#/components/responses/Conflict"
                    },
                    "429": {
                        "$ref": "#/components/responses/RateLimited"
                    },
                    "500": {
                        "$ref": "#/components/responses/InternalError"
                    },
                    "503": {
                        "$ref": "#/components/responses/ServiceUnavailable"
                    }
                }
            },
            "patch": {
                "tags": [
                    "Drivers"
                ],
                "operationId": "updateDriver",
                "summary": "Update driver profile",
                "security": [
                    {
                        "bearerAuth": []
                    }
                ],
                "x-roles": [
                    "company_admin"
                ],
                "parameters": [
                    {
                        "name": "id",
                        "in": "path",
                        "required": true,
                        "schema": {
                            "type": "string",
                            "pattern": "^[a-fA-F0-9]{24}$"
                        }
                    }
                ],
                "responses": {
                    "200": {
                        "description": "Successful response",
                        "content": {
                            "application/json": {
                                "schema": {
                                    "type": "object",
                                    "properties": {
                                        "success": {
                                            "type": "boolean",
                                            "example": true
                                        },
                                        "message": {
                                            "type": "string"
                                        },
                                        "driver": {
                                            "$ref": "#/components/schemas/FleetDriver"
                                        }
                                    },
                                    "required": [
                                        "success"
                                    ]
                                }
                            }
                        }
                    },
                    "400": {
                        "$ref": "#/components/responses/BadRequest"
                    },
                    "401": {
                        "$ref": "#/components/responses/Unauthorized"
                    },
                    "403": {
                        "$ref": "#/components/responses/Forbidden"
                    },
                    "404": {
                        "$ref": "#/components/responses/NotFound"
                    },
                    "409": {
                        "$ref": "#/components/responses/Conflict"
                    },
                    "413": {
                        "$ref": "#/components/responses/PayloadTooLarge"
                    },
                    "415": {
                        "$ref": "#/components/responses/UnsupportedMediaType"
                    },
                    "429": {
                        "$ref": "#/components/responses/RateLimited"
                    },
                    "500": {
                        "$ref": "#/components/responses/InternalError"
                    },
                    "503": {
                        "$ref": "#/components/responses/ServiceUnavailable"
                    }
                },
                "requestBody": {
                    "required": true,
                    "content": {
                        "application/json": {
                            "schema": {
                                "type": "object",
                                "properties": {
                                    "joiningDate": {
                                        "type": "string",
                                        "format": "date"
                                    },
                                    "licenseCategories": {
                                        "type": "array",
                                        "items": {
                                            "type": "string"
                                        },
                                        "minItems": 1,
                                        "maxItems": 10
                                    }
                                },
                                "additionalProperties": false
                            }
                        }
                    }
                }
            }
        }
    }
}
