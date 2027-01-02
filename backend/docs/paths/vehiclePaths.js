module.exports = {
    "schemas": {
        "FleetVehicle": {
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
                "registrationNumber": {
                    "type": "string"
                },
                "vehicleType": {
                    "type": "string",
                    "enum": [
                        "two_wheeler",
                        "three_wheeler",
                        "car",
                        "van",
                        "pickup",
                        "mini_truck",
                        "truck",
                        "heavy_truck"
                    ]
                },
                "manufacturer": {
                    "type": "string"
                },
                "model": {
                    "type": "string"
                },
                "manufacturingYear": {
                    "type": "integer"
                },
                "fuelType": {
                    "type": "string",
                    "enum": [
                        "petrol",
                        "diesel",
                        "cng",
                        "electric",
                        "hybrid",
                        "lpg"
                    ]
                },
                "chassisNumber": {
                    "type": "string"
                },
                "engineNumber": {
                    "type": "string"
                },
                "loadCapacityKg": {
                    "type": "number",
                    "minimum": 0
                },
                "odometerKm": {
                    "type": "number",
                    "minimum": 0
                },
                "availabilityStatus": {
                    "type": "string",
                    "enum": [
                        "available",
                        "assigned",
                        "on_trip",
                        "maintenance",
                        "unavailable"
                    ]
                },
                "assignedDriver": {
                    "type": "string",
                    "pattern": "^[a-fA-F0-9]{24}$",
                    "nullable": true
                },
                "isActive": {
                    "type": "boolean"
                },
                "documents": {
                    "type": "object"
                },
                "documentSummary": {
                    "type": "object"
                }
            }
        }
    },
    "paths": {
        "/api/vehicles": {
            "post": {
                "tags": [
                    "Vehicles"
                ],
                "operationId": "createVehicle",
                "summary": "Register vehicle",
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
                                        "vehicle": {
                                            "$ref": "#/components/schemas/FleetVehicle"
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
                                    "registrationNumber": {
                                        "type": "string"
                                    },
                                    "vehicleType": {
                                        "type": "string",
                                        "enum": [
                                            "two_wheeler",
                                            "three_wheeler",
                                            "car",
                                            "van",
                                            "pickup",
                                            "mini_truck",
                                            "truck",
                                            "heavy_truck"
                                        ]
                                    },
                                    "manufacturer": {
                                        "type": "string"
                                    },
                                    "model": {
                                        "type": "string"
                                    },
                                    "manufacturingYear": {
                                        "type": "integer"
                                    },
                                    "fuelType": {
                                        "type": "string",
                                        "enum": [
                                            "petrol",
                                            "diesel",
                                            "cng",
                                            "electric",
                                            "hybrid",
                                            "lpg"
                                        ]
                                    },
                                    "chassisNumber": {
                                        "type": "string"
                                    },
                                    "engineNumber": {
                                        "type": "string"
                                    },
                                    "loadCapacityKg": {
                                        "type": "number",
                                        "minimum": 0
                                    },
                                    "odometerKm": {
                                        "type": "number",
                                        "minimum": 0
                                    }
                                },
                                "required": [
                                    "registrationNumber",
                                    "vehicleType",
                                    "manufacturer",
                                    "model",
                                    "manufacturingYear",
                                    "fuelType",
                                    "loadCapacityKg"
                                ],
                                "additionalProperties": false
                            }
                        }
                    }
                }
            },
            "get": {
                "tags": [
                    "Vehicles"
                ],
                "operationId": "getAllVehicles",
                "summary": "List vehicles",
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
                        "name": "vehicleType",
                        "in": "query",
                        "required": false,
                        "schema": {
                            "type": "string",
                            "enum": [
                                "two_wheeler",
                                "three_wheeler",
                                "car",
                                "van",
                                "pickup",
                                "mini_truck",
                                "truck",
                                "heavy_truck"
                            ]
                        }
                    },
                    {
                        "name": "fuelType",
                        "in": "query",
                        "required": false,
                        "schema": {
                            "type": "string",
                            "enum": [
                                "petrol",
                                "diesel",
                                "cng",
                                "electric",
                                "hybrid",
                                "lpg"
                            ]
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
                                "maintenance",
                                "unavailable"
                            ]
                        }
                    },
                    {
                        "name": "documentStatus",
                        "in": "query",
                        "required": false,
                        "schema": {
                            "type": "string",
                            "enum": [
                                "valid",
                                "missing",
                                "expired",
                                "expiring_soon"
                            ]
                        }
                    },
                    {
                        "name": "isAssigned",
                        "in": "query",
                        "required": false,
                        "schema": {
                            "type": "boolean"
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
                                "registration_asc",
                                "registration_desc",
                                "odometer_asc",
                                "odometer_desc",
                                "capacity_asc",
                                "capacity_desc"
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
                                        "vehicles": {
                                            "type": "array",
                                            "items": {
                                                "$ref": "#/components/schemas/FleetVehicle"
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
                                                "totalVehicles": {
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
        "/api/vehicles/{id}/documents": {
            "get": {
                "tags": [
                    "Vehicles"
                ],
                "operationId": "getVehicleDocuments",
                "summary": "Get vehicle documents",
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
                                        "documentSummary": {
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
                    "Vehicles"
                ],
                "operationId": "updateVehicleDocuments",
                "summary": "Update vehicle documents",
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
                                        "vehicle": {
                                            "$ref": "#/components/schemas/FleetVehicle"
                                        },
                                        "documentSummary": {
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
                                    "registrationCertificate": {
                                        "type": "object",
                                        "properties": {
                                            "documentNumber": {
                                                "type": "string"
                                            },
                                            "expiryDate": {
                                                "type": "string",
                                                "format": "date"
                                            }
                                        },
                                        "additionalProperties": false
                                    },
                                    "insurance": {
                                        "type": "object",
                                        "properties": {
                                            "documentNumber": {
                                                "type": "string"
                                            },
                                            "expiryDate": {
                                                "type": "string",
                                                "format": "date"
                                            }
                                        },
                                        "additionalProperties": false
                                    },
                                    "fitnessCertificate": {
                                        "type": "object",
                                        "properties": {
                                            "documentNumber": {
                                                "type": "string"
                                            },
                                            "expiryDate": {
                                                "type": "string",
                                                "format": "date"
                                            }
                                        },
                                        "additionalProperties": false
                                    },
                                    "permit": {
                                        "type": "object",
                                        "properties": {
                                            "documentNumber": {
                                                "type": "string"
                                            },
                                            "expiryDate": {
                                                "type": "string",
                                                "format": "date"
                                            }
                                        },
                                        "additionalProperties": false
                                    },
                                    "pollutionCertificate": {
                                        "type": "object",
                                        "properties": {
                                            "documentNumber": {
                                                "type": "string"
                                            },
                                            "expiryDate": {
                                                "type": "string",
                                                "format": "date"
                                            }
                                        },
                                        "additionalProperties": false
                                    }
                                },
                                "additionalProperties": false
                            }
                        }
                    }
                }
            }
        },
        "/api/vehicles/{id}/availability": {
            "patch": {
                "tags": [
                    "Vehicles"
                ],
                "operationId": "updateVehicleAvailability",
                "summary": "Update vehicle availability",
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
                                        "vehicle": {
                                            "$ref": "#/components/schemas/FleetVehicle"
                                        },
                                        "documentSummary": {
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
                                    "availabilityStatus": {
                                        "type": "string",
                                        "enum": [
                                            "available",
                                            "maintenance",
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
        "/api/vehicles/{id}/assign-driver": {
            "patch": {
                "tags": [
                    "Vehicles"
                ],
                "operationId": "assignDriver",
                "summary": "Assign driver",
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
                                        "vehicle": {
                                            "$ref": "#/components/schemas/FleetVehicle"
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
                                    "driverId": {
                                        "type": "string",
                                        "pattern": "^[a-fA-F0-9]{24}$"
                                    }
                                },
                                "required": [
                                    "driverId"
                                ],
                                "additionalProperties": false
                            }
                        }
                    }
                }
            }
        },
        "/api/vehicles/{id}/unassign-driver": {
            "patch": {
                "tags": [
                    "Vehicles"
                ],
                "operationId": "unassignDriver",
                "summary": "Unassign driver",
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
                                        "vehicle": {
                                            "$ref": "#/components/schemas/FleetVehicle"
                                        },
                                        "previousDriverId": {
                                            "type": "string",
                                            "pattern": "^[a-fA-F0-9]{24}$"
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
        "/api/vehicles/{id}": {
            "get": {
                "tags": [
                    "Vehicles"
                ],
                "operationId": "getVehicleById",
                "summary": "Get vehicle",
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
                                        "vehicle": {
                                            "$ref": "#/components/schemas/FleetVehicle"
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
                    "Vehicles"
                ],
                "operationId": "updateVehicle",
                "summary": "Update vehicle",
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
                                        "vehicle": {
                                            "$ref": "#/components/schemas/FleetVehicle"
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
                                    "registrationNumber": {
                                        "type": "string"
                                    },
                                    "vehicleType": {
                                        "type": "string",
                                        "enum": [
                                            "two_wheeler",
                                            "three_wheeler",
                                            "car",
                                            "van",
                                            "pickup",
                                            "mini_truck",
                                            "truck",
                                            "heavy_truck"
                                        ]
                                    },
                                    "manufacturer": {
                                        "type": "string"
                                    },
                                    "model": {
                                        "type": "string"
                                    },
                                    "manufacturingYear": {
                                        "type": "integer"
                                    },
                                    "fuelType": {
                                        "type": "string",
                                        "enum": [
                                            "petrol",
                                            "diesel",
                                            "cng",
                                            "electric",
                                            "hybrid",
                                            "lpg"
                                        ]
                                    },
                                    "chassisNumber": {
                                        "type": "string"
                                    },
                                    "engineNumber": {
                                        "type": "string"
                                    },
                                    "loadCapacityKg": {
                                        "type": "number",
                                        "minimum": 0
                                    },
                                    "odometerKm": {
                                        "type": "number",
                                        "minimum": 0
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
