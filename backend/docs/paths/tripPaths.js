module.exports = {
    "schemas": {
        "FleetTrip": {
            "type": "object",
            "properties": {
                "_id": {
                    "type": "string",
                    "pattern": "^[a-fA-F0-9]{24}$"
                },
                "companyId": {
                    "type": "string",
                    "pattern": "^[a-fA-F0-9]{24}$"
                },
                "tripNumber": {
                    "type": "string"
                },
                "driverId": {
                    "oneOf": [
                        {
                            "type": "string",
                            "pattern": "^[a-fA-F0-9]{24}$"
                        },
                        {
                            "$ref": "#/components/schemas/FleetDriver"
                        }
                    ]
                },
                "vehicleId": {
                    "oneOf": [
                        {
                            "type": "string",
                            "pattern": "^[a-fA-F0-9]{24}$"
                        },
                        {
                            "$ref": "#/components/schemas/FleetVehicle"
                        }
                    ]
                },
                "deliveryIds": {
                    "type": "array",
                    "items": {
                        "oneOf": [
                            {
                                "type": "string",
                                "pattern": "^[a-fA-F0-9]{24}$"
                            },
                            {
                                "$ref": "#/components/schemas/FleetDelivery"
                            }
                        ]
                    }
                },
                "scheduledStartAt": {
                    "type": "string",
                    "format": "date-time"
                },
                "expectedEndAt": {
                    "type": "string",
                    "format": "date-time"
                },
                "notes": {
                    "type": "string"
                },
                "status": {
                    "type": "string",
                    "enum": [
                        "assigned",
                        "in_progress",
                        "completed",
                        "cancelled",
                        "failed"
                    ]
                },
                "isActive": {
                    "type": "boolean"
                },
                "totalWeightKg": {
                    "type": "number",
                    "minimum": 0
                },
                "vehicleCapacityKg": {
                    "type": "number",
                    "minimum": 0
                },
                "startOdometerKm": {
                    "type": "number",
                    "minimum": 0,
                    "nullable": true
                },
                "endOdometerKm": {
                    "type": "number",
                    "minimum": 0,
                    "nullable": true
                },
                "loadSummary": {
                    "type": "object"
                },
                "tripMetrics": {
                    "type": "object"
                },
                "statusHistory": {
                    "type": "array",
                    "items": {
                        "type": "object"
                    }
                }
            }
        }
    },
    "paths": {
        "/api/trips/validate-dispatch": {
            "post": {
                "tags": [
                    "Trips"
                ],
                "operationId": "validateDispatch",
                "summary": "Validate dispatch eligibility",
                "security": [
                    {
                        "bearerAuth": []
                    }
                ],
                "x-roles": [
                    "company_admin",
                    "dispatcher"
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
                                        "eligibility": {
                                            "type": "object"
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
                                    "driverId": {
                                        "type": "string",
                                        "pattern": "^[a-fA-F0-9]{24}$"
                                    },
                                    "vehicleId": {
                                        "type": "string",
                                        "pattern": "^[a-fA-F0-9]{24}$"
                                    },
                                    "deliveryIds": {
                                        "type": "array",
                                        "items": {
                                            "type": "string",
                                            "pattern": "^[a-fA-F0-9]{24}$"
                                        },
                                        "minItems": 1,
                                        "maxItems": 50,
                                        "uniqueItems": true
                                    },
                                    "scheduledStartAt": {
                                        "type": "string",
                                        "format": "date-time"
                                    },
                                    "expectedEndAt": {
                                        "type": "string",
                                        "format": "date-time"
                                    },
                                    "notes": {
                                        "type": "string"
                                    }
                                },
                                "required": [
                                    "driverId",
                                    "vehicleId",
                                    "deliveryIds",
                                    "scheduledStartAt",
                                    "expectedEndAt"
                                ],
                                "additionalProperties": false
                            }
                        }
                    }
                }
            }
        },
        "/api/trips": {
            "post": {
                "tags": [
                    "Trips"
                ],
                "operationId": "createTrip",
                "summary": "Create trip and reserve resources",
                "security": [
                    {
                        "bearerAuth": []
                    }
                ],
                "x-roles": [
                    "company_admin",
                    "dispatcher"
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
                                        "trip": {
                                            "$ref": "#/components/schemas/FleetTrip"
                                        },
                                        "reservationSummary": {
                                            "type": "object"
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
                                    "driverId": {
                                        "type": "string",
                                        "pattern": "^[a-fA-F0-9]{24}$"
                                    },
                                    "vehicleId": {
                                        "type": "string",
                                        "pattern": "^[a-fA-F0-9]{24}$"
                                    },
                                    "deliveryIds": {
                                        "type": "array",
                                        "items": {
                                            "type": "string",
                                            "pattern": "^[a-fA-F0-9]{24}$"
                                        },
                                        "minItems": 1,
                                        "maxItems": 50,
                                        "uniqueItems": true
                                    },
                                    "scheduledStartAt": {
                                        "type": "string",
                                        "format": "date-time"
                                    },
                                    "expectedEndAt": {
                                        "type": "string",
                                        "format": "date-time"
                                    },
                                    "notes": {
                                        "type": "string"
                                    }
                                },
                                "required": [
                                    "driverId",
                                    "vehicleId",
                                    "deliveryIds",
                                    "scheduledStartAt",
                                    "expectedEndAt"
                                ],
                                "additionalProperties": false
                            }
                        }
                    }
                }
            },
            "get": {
                "tags": [
                    "Trips"
                ],
                "operationId": "getAllTrips",
                "summary": "List company trips",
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
                        "name": "status",
                        "in": "query",
                        "required": false,
                        "schema": {
                            "type": "string",
                            "enum": [
                                "assigned",
                                "in_progress",
                                "completed",
                                "cancelled",
                                "failed"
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
                                "start_asc",
                                "start_desc",
                                "end_asc",
                                "end_desc",
                                "weight_asc",
                                "weight_desc"
                            ]
                        }
                    },
                    {
                        "name": "driverId",
                        "in": "query",
                        "required": false,
                        "schema": {
                            "type": "string",
                            "pattern": "^[a-fA-F0-9]{24}$"
                        }
                    },
                    {
                        "name": "vehicleId",
                        "in": "query",
                        "required": false,
                        "schema": {
                            "type": "string",
                            "pattern": "^[a-fA-F0-9]{24}$"
                        }
                    },
                    {
                        "name": "deliveryId",
                        "in": "query",
                        "required": false,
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
                                        "trips": {
                                            "type": "array",
                                            "items": {
                                                "$ref": "#/components/schemas/FleetTrip"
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
                                                "totalTrips": {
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
        "/api/trips/me": {
            "get": {
                "tags": [
                    "Trips"
                ],
                "operationId": "getMyTrips",
                "summary": "List own trips",
                "security": [
                    {
                        "bearerAuth": []
                    }
                ],
                "x-roles": [
                    "driver"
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
                        "name": "status",
                        "in": "query",
                        "required": false,
                        "schema": {
                            "type": "string",
                            "enum": [
                                "assigned",
                                "in_progress",
                                "completed",
                                "cancelled",
                                "failed"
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
                                "start_asc",
                                "start_desc",
                                "end_asc",
                                "end_desc",
                                "weight_asc",
                                "weight_desc"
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
                                        "message": {
                                            "type": "string"
                                        },
                                        "driverId": {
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
                                        },
                                        "trips": {
                                            "type": "array",
                                            "items": {
                                                "$ref": "#/components/schemas/FleetTrip"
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
                                                "totalTrips": {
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
        "/api/trips/me/active": {
            "get": {
                "tags": [
                    "Trips"
                ],
                "operationId": "getMyActiveTrip",
                "summary": "Get own active trip",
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
                                        "driverId": {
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
                                        },
                                        "hasActiveTrip": {
                                            "type": "boolean"
                                        },
                                        "trip": {
                                            "type": "object",
                                            "nullable": true,
                                            "additionalProperties": true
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
        "/api/trips/me/{id}": {
            "get": {
                "tags": [
                    "Trips"
                ],
                "operationId": "getMyTripById",
                "summary": "Get own trip details",
                "security": [
                    {
                        "bearerAuth": []
                    }
                ],
                "x-roles": [
                    "driver"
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
                                        "trip": {
                                            "$ref": "#/components/schemas/FleetTrip"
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
        "/api/trips/{id}/start": {
            "patch": {
                "tags": [
                    "Trips"
                ],
                "operationId": "startTrip",
                "summary": "Start trip",
                "security": [
                    {
                        "bearerAuth": []
                    }
                ],
                "x-roles": [
                    "company_admin",
                    "dispatcher",
                    "driver"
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
                                        "trip": {
                                            "$ref": "#/components/schemas/FleetTrip"
                                        },
                                        "executionSummary": {
                                            "type": "object"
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
                                    "startOdometerKm": {
                                        "type": "number",
                                        "minimum": 0
                                    },
                                    "remarks": {
                                        "type": "string",
                                        "maxLength": 500
                                    }
                                },
                                "required": [
                                    "startOdometerKm"
                                ],
                                "additionalProperties": false
                            }
                        }
                    }
                }
            }
        },
        "/api/trips/{id}/deliveries/{deliveryId}/pickup": {
            "patch": {
                "tags": [
                    "Trips"
                ],
                "operationId": "pickupDelivery",
                "summary": "Pickup delivery",
                "security": [
                    {
                        "bearerAuth": []
                    }
                ],
                "x-roles": [
                    "company_admin",
                    "dispatcher",
                    "driver"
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
                    },
                    {
                        "name": "deliveryId",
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
                                        "tripId": {
                                            "type": "string",
                                            "pattern": "^[a-fA-F0-9]{24}$"
                                        },
                                        "tripNumber": {
                                            "type": "string"
                                        },
                                        "tripStatus": {
                                            "type": "string",
                                            "enum": [
                                                "assigned",
                                                "in_progress",
                                                "completed",
                                                "cancelled",
                                                "failed"
                                            ]
                                        },
                                        "delivery": {
                                            "$ref": "#/components/schemas/FleetDelivery"
                                        },
                                        "pickupSummary": {
                                            "type": "object"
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
                    "required": false,
                    "content": {
                        "application/json": {
                            "schema": {
                                "type": "object",
                                "properties": {
                                    "remarks": {
                                        "type": "string",
                                        "maxLength": 500
                                    }
                                },
                                "additionalProperties": false
                            }
                        }
                    }
                }
            }
        },
        "/api/trips/{id}/deliveries/{deliveryId}/arrive": {
            "patch": {
                "tags": [
                    "Trips"
                ],
                "operationId": "arriveDelivery",
                "summary": "Record arrival",
                "security": [
                    {
                        "bearerAuth": []
                    }
                ],
                "x-roles": [
                    "company_admin",
                    "dispatcher",
                    "driver"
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
                    },
                    {
                        "name": "deliveryId",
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
                                        "tripId": {
                                            "type": "string",
                                            "pattern": "^[a-fA-F0-9]{24}$"
                                        },
                                        "tripNumber": {
                                            "type": "string"
                                        },
                                        "tripStatus": {
                                            "type": "string",
                                            "enum": [
                                                "assigned",
                                                "in_progress",
                                                "completed",
                                                "cancelled",
                                                "failed"
                                            ]
                                        },
                                        "delivery": {
                                            "$ref": "#/components/schemas/FleetDelivery"
                                        },
                                        "deliveryProgress": {
                                            "type": "object"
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
                    "required": false,
                    "content": {
                        "application/json": {
                            "schema": {
                                "type": "object",
                                "properties": {
                                    "remarks": {
                                        "type": "string",
                                        "maxLength": 500
                                    }
                                },
                                "additionalProperties": false
                            }
                        }
                    }
                }
            }
        },
        "/api/trips/{id}/deliveries/{deliveryId}/complete": {
            "patch": {
                "tags": [
                    "Trips"
                ],
                "operationId": "completeDelivery",
                "summary": "Complete delivery",
                "security": [
                    {
                        "bearerAuth": []
                    }
                ],
                "x-roles": [
                    "company_admin",
                    "dispatcher",
                    "driver"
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
                    },
                    {
                        "name": "deliveryId",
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
                                        "tripId": {
                                            "type": "string",
                                            "pattern": "^[a-fA-F0-9]{24}$"
                                        },
                                        "tripNumber": {
                                            "type": "string"
                                        },
                                        "tripStatus": {
                                            "type": "string",
                                            "enum": [
                                                "assigned",
                                                "in_progress",
                                                "completed",
                                                "cancelled",
                                                "failed"
                                            ]
                                        },
                                        "delivery": {
                                            "$ref": "#/components/schemas/FleetDelivery"
                                        },
                                        "deliveryProgress": {
                                            "type": "object"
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
                    "required": false,
                    "content": {
                        "application/json": {
                            "schema": {
                                "type": "object",
                                "properties": {
                                    "remarks": {
                                        "type": "string",
                                        "maxLength": 500
                                    }
                                },
                                "additionalProperties": false
                            }
                        }
                    }
                }
            }
        },
        "/api/trips/{id}/complete": {
            "patch": {
                "tags": [
                    "Trips"
                ],
                "operationId": "completeTrip",
                "summary": "Complete trip and release resources",
                "security": [
                    {
                        "bearerAuth": []
                    }
                ],
                "x-roles": [
                    "company_admin",
                    "dispatcher",
                    "driver"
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
                                        "trip": {
                                            "$ref": "#/components/schemas/FleetTrip"
                                        },
                                        "completionSummary": {
                                            "type": "object"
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
                                    "endOdometerKm": {
                                        "type": "number",
                                        "minimum": 0
                                    },
                                    "remarks": {
                                        "type": "string",
                                        "maxLength": 500
                                    }
                                },
                                "required": [
                                    "endOdometerKm"
                                ],
                                "additionalProperties": false
                            }
                        }
                    }
                }
            }
        },
        "/api/trips/{id}/cancel": {
            "patch": {
                "tags": [
                    "Trips"
                ],
                "operationId": "cancelTrip",
                "summary": "Cancel trip and release resources",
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
                                        "trip": {
                                            "$ref": "#/components/schemas/FleetTrip"
                                        },
                                        "cancellationSummary": {
                                            "type": "object"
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
                                    "reason": {
                                        "type": "string"
                                    },
                                    "remarks": {
                                        "type": "string",
                                        "maxLength": 500
                                    }
                                },
                                "required": [
                                    "reason"
                                ],
                                "additionalProperties": false
                            }
                        }
                    }
                }
            }
        },
        "/api/trips/{id}/fail": {
            "patch": {
                "tags": [
                    "Trips"
                ],
                "operationId": "failTrip",
                "summary": "Fail trip and release resources",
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
                                        "trip": {
                                            "$ref": "#/components/schemas/FleetTrip"
                                        },
                                        "failureSummary": {
                                            "type": "object"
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
                                    "reason": {
                                        "type": "string"
                                    },
                                    "endOdometerKm": {
                                        "type": "number",
                                        "minimum": 0
                                    },
                                    "remarks": {
                                        "type": "string",
                                        "maxLength": 500
                                    }
                                },
                                "required": [
                                    "reason"
                                ],
                                "additionalProperties": false
                            }
                        }
                    }
                }
            }
        },
        "/api/trips/{id}": {
            "get": {
                "tags": [
                    "Trips"
                ],
                "operationId": "getTripById",
                "summary": "Get trip details",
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
                                        "trip": {
                                            "$ref": "#/components/schemas/FleetTrip"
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
        }
    }
}
