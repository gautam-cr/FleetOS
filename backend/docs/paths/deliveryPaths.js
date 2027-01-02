module.exports = {
    "schemas": {
        "FleetDelivery": {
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
                "trackingNumber": {
                    "type": "string"
                },
                "customerId": {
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
                "pickupAddress": {
                    "type": "object",
                    "properties": {
                        "contactName": {
                            "type": "string"
                        },
                        "contactPhone": {
                            "type": "string"
                        },
                        "addressLine": {
                            "type": "string"
                        },
                        "city": {
                            "type": "string"
                        },
                        "state": {
                            "type": "string"
                        },
                        "postalCode": {
                            "type": "string"
                        },
                        "country": {
                            "type": "string",
                            "enum": [
                                "India"
                            ]
                        },
                        "location": {
                            "type": "object",
                            "properties": {
                                "type": {
                                    "type": "string",
                                    "enum": [
                                        "Point"
                                    ]
                                },
                                "coordinates": {
                                    "type": "array",
                                    "minItems": 2,
                                    "maxItems": 2,
                                    "items": {
                                        "type": "number"
                                    },
                                    "example": [
                                        76.35,
                                        10.1
                                    ],
                                    "description": "Longitude followed by latitude"
                                }
                            },
                            "required": [
                                "coordinates"
                            ],
                            "additionalProperties": false
                        }
                    },
                    "required": [
                        "contactName",
                        "contactPhone",
                        "addressLine",
                        "city",
                        "postalCode"
                    ],
                    "additionalProperties": false
                },
                "deliveryAddress": {
                    "type": "object",
                    "properties": {
                        "contactName": {
                            "type": "string"
                        },
                        "contactPhone": {
                            "type": "string"
                        },
                        "addressLine": {
                            "type": "string"
                        },
                        "city": {
                            "type": "string"
                        },
                        "state": {
                            "type": "string"
                        },
                        "postalCode": {
                            "type": "string"
                        },
                        "country": {
                            "type": "string",
                            "enum": [
                                "India"
                            ]
                        },
                        "location": {
                            "type": "object",
                            "properties": {
                                "type": {
                                    "type": "string",
                                    "enum": [
                                        "Point"
                                    ]
                                },
                                "coordinates": {
                                    "type": "array",
                                    "minItems": 2,
                                    "maxItems": 2,
                                    "items": {
                                        "type": "number"
                                    },
                                    "example": [
                                        76.35,
                                        10.1
                                    ],
                                    "description": "Longitude followed by latitude"
                                }
                            },
                            "required": [
                                "coordinates"
                            ],
                            "additionalProperties": false
                        }
                    },
                    "required": [
                        "contactName",
                        "contactPhone",
                        "addressLine",
                        "city",
                        "postalCode"
                    ],
                    "additionalProperties": false
                },
                "packageDetails": {
                    "type": "object",
                    "properties": {
                        "description": {
                            "type": "string"
                        },
                        "weightKg": {
                            "type": "number",
                            "minimum": 0,
                            "exclusiveMinimum": true
                        },
                        "quantity": {
                            "type": "integer",
                            "minimum": 1
                        },
                        "isFragile": {
                            "type": "boolean"
                        }
                    },
                    "required": [
                        "description",
                        "weightKg",
                        "quantity"
                    ],
                    "additionalProperties": false
                },
                "scheduledPickupAt": {
                    "type": "string",
                    "format": "date-time"
                },
                "expectedDeliveryAt": {
                    "type": "string",
                    "format": "date-time"
                },
                "priority": {
                    "type": "string",
                    "enum": [
                        "low",
                        "normal",
                        "high",
                        "urgent"
                    ]
                },
                "specialInstructions": {
                    "type": "string"
                },
                "status": {
                    "type": "string",
                    "enum": [
                        "created",
                        "assigned",
                        "in_transit",
                        "arrived",
                        "delivered",
                        "cancelled",
                        "failed"
                    ]
                }
            }
        },
        "FleetCustomerDelivery": {
            "type": "object",
            "properties": {
                "deliveryId": {
                    "type": "string",
                    "pattern": "^[a-fA-F0-9]{24}$"
                },
                "trackingNumber": {
                    "type": "string"
                },
                "status": {
                    "type": "string",
                    "enum": [
                        "created",
                        "assigned",
                        "in_transit",
                        "arrived",
                        "delivered",
                        "cancelled",
                        "failed"
                    ]
                },
                "statusMessage": {
                    "type": "string"
                },
                "priority": {
                    "type": "string",
                    "enum": [
                        "low",
                        "normal",
                        "high",
                        "urgent"
                    ]
                },
                "origin": {
                    "type": "object"
                },
                "destination": {
                    "type": "object"
                },
                "scheduledPickupAt": {
                    "type": "string",
                    "format": "date-time"
                },
                "expectedDeliveryAt": {
                    "type": "string",
                    "format": "date-time"
                },
                "actualTimestamps": {
                    "type": "object"
                }
            }
        }
    },
    "paths": {
        "/api/deliveries": {
            "post": {
                "tags": [
                    "Deliveries"
                ],
                "operationId": "createDelivery",
                "summary": "Create delivery order",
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
                                        "delivery": {
                                            "$ref": "#/components/schemas/FleetDelivery"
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
                                    "customerId": {
                                        "type": "string",
                                        "pattern": "^[a-fA-F0-9]{24}$"
                                    },
                                    "pickupAddress": {
                                        "type": "object",
                                        "properties": {
                                            "contactName": {
                                                "type": "string"
                                            },
                                            "contactPhone": {
                                                "type": "string"
                                            },
                                            "addressLine": {
                                                "type": "string"
                                            },
                                            "city": {
                                                "type": "string"
                                            },
                                            "state": {
                                                "type": "string"
                                            },
                                            "postalCode": {
                                                "type": "string"
                                            },
                                            "country": {
                                                "type": "string",
                                                "enum": [
                                                    "India"
                                                ]
                                            },
                                            "location": {
                                                "type": "object",
                                                "properties": {
                                                    "type": {
                                                        "type": "string",
                                                        "enum": [
                                                            "Point"
                                                        ]
                                                    },
                                                    "coordinates": {
                                                        "type": "array",
                                                        "minItems": 2,
                                                        "maxItems": 2,
                                                        "items": {
                                                            "type": "number"
                                                        },
                                                        "example": [
                                                            76.35,
                                                            10.1
                                                        ],
                                                        "description": "Longitude followed by latitude"
                                                    }
                                                },
                                                "required": [
                                                    "coordinates"
                                                ],
                                                "additionalProperties": false
                                            }
                                        },
                                        "required": [
                                            "contactName",
                                            "contactPhone",
                                            "addressLine",
                                            "city",
                                            "postalCode"
                                        ],
                                        "additionalProperties": false
                                    },
                                    "deliveryAddress": {
                                        "type": "object",
                                        "properties": {
                                            "contactName": {
                                                "type": "string"
                                            },
                                            "contactPhone": {
                                                "type": "string"
                                            },
                                            "addressLine": {
                                                "type": "string"
                                            },
                                            "city": {
                                                "type": "string"
                                            },
                                            "state": {
                                                "type": "string"
                                            },
                                            "postalCode": {
                                                "type": "string"
                                            },
                                            "country": {
                                                "type": "string",
                                                "enum": [
                                                    "India"
                                                ]
                                            },
                                            "location": {
                                                "type": "object",
                                                "properties": {
                                                    "type": {
                                                        "type": "string",
                                                        "enum": [
                                                            "Point"
                                                        ]
                                                    },
                                                    "coordinates": {
                                                        "type": "array",
                                                        "minItems": 2,
                                                        "maxItems": 2,
                                                        "items": {
                                                            "type": "number"
                                                        },
                                                        "example": [
                                                            76.35,
                                                            10.1
                                                        ],
                                                        "description": "Longitude followed by latitude"
                                                    }
                                                },
                                                "required": [
                                                    "coordinates"
                                                ],
                                                "additionalProperties": false
                                            }
                                        },
                                        "required": [
                                            "contactName",
                                            "contactPhone",
                                            "addressLine",
                                            "city",
                                            "postalCode"
                                        ],
                                        "additionalProperties": false
                                    },
                                    "packageDetails": {
                                        "type": "object",
                                        "properties": {
                                            "description": {
                                                "type": "string"
                                            },
                                            "weightKg": {
                                                "type": "number",
                                                "minimum": 0,
                                                "exclusiveMinimum": true
                                            },
                                            "quantity": {
                                                "type": "integer",
                                                "minimum": 1
                                            },
                                            "isFragile": {
                                                "type": "boolean"
                                            }
                                        },
                                        "required": [
                                            "description",
                                            "weightKg",
                                            "quantity"
                                        ],
                                        "additionalProperties": false
                                    },
                                    "scheduledPickupAt": {
                                        "type": "string",
                                        "format": "date-time"
                                    },
                                    "expectedDeliveryAt": {
                                        "type": "string",
                                        "format": "date-time"
                                    },
                                    "priority": {
                                        "type": "string",
                                        "enum": [
                                            "low",
                                            "normal",
                                            "high",
                                            "urgent"
                                        ]
                                    },
                                    "specialInstructions": {
                                        "type": "string"
                                    }
                                },
                                "required": [
                                    "customerId",
                                    "pickupAddress",
                                    "deliveryAddress",
                                    "packageDetails",
                                    "scheduledPickupAt",
                                    "expectedDeliveryAt"
                                ],
                                "additionalProperties": false
                            }
                        }
                    }
                }
            },
            "get": {
                "tags": [
                    "Deliveries"
                ],
                "operationId": "getAllDeliveries",
                "summary": "List company deliveries",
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
                                "created",
                                "assigned",
                                "in_transit",
                                "arrived",
                                "delivered",
                                "cancelled",
                                "failed"
                            ]
                        }
                    },
                    {
                        "name": "priority",
                        "in": "query",
                        "required": false,
                        "schema": {
                            "type": "string",
                            "enum": [
                                "low",
                                "normal",
                                "high",
                                "urgent"
                            ]
                        }
                    },
                    {
                        "name": "pickupFrom",
                        "in": "query",
                        "required": false,
                        "schema": {
                            "type": "string",
                            "format": "date"
                        }
                    },
                    {
                        "name": "pickupTo",
                        "in": "query",
                        "required": false,
                        "schema": {
                            "type": "string",
                            "format": "date"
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
                                "pickup_asc",
                                "pickup_desc",
                                "delivery_asc",
                                "delivery_desc",
                                "weight_asc",
                                "weight_desc"
                            ]
                        }
                    },
                    {
                        "name": "customerId",
                        "in": "query",
                        "required": false,
                        "schema": {
                            "type": "string",
                            "pattern": "^[a-fA-F0-9]{24}$"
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
                        "name": "isAssigned",
                        "in": "query",
                        "required": false,
                        "schema": {
                            "type": "boolean"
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
                                        "deliveries": {
                                            "type": "array",
                                            "items": {
                                                "$ref": "#/components/schemas/FleetDelivery"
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
                                                "totalDeliveries": {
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
        "/api/deliveries/me": {
            "get": {
                "tags": [
                    "Deliveries"
                ],
                "operationId": "getMyDeliveries",
                "summary": "List own deliveries",
                "security": [
                    {
                        "bearerAuth": []
                    }
                ],
                "x-roles": [
                    "customer"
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
                                "created",
                                "assigned",
                                "in_transit",
                                "arrived",
                                "delivered",
                                "cancelled",
                                "failed"
                            ]
                        }
                    },
                    {
                        "name": "priority",
                        "in": "query",
                        "required": false,
                        "schema": {
                            "type": "string",
                            "enum": [
                                "low",
                                "normal",
                                "high",
                                "urgent"
                            ]
                        }
                    },
                    {
                        "name": "pickupFrom",
                        "in": "query",
                        "required": false,
                        "schema": {
                            "type": "string",
                            "format": "date"
                        }
                    },
                    {
                        "name": "pickupTo",
                        "in": "query",
                        "required": false,
                        "schema": {
                            "type": "string",
                            "format": "date"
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
                                "pickup_asc",
                                "pickup_desc",
                                "delivery_asc",
                                "delivery_desc",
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
                                        "count": {
                                            "type": "integer",
                                            "minimum": 0
                                        },
                                        "deliveries": {
                                            "type": "array",
                                            "items": {
                                                "$ref": "#/components/schemas/FleetCustomerDelivery"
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
                                                "totalDeliveries": {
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
        "/api/deliveries/me/tracking/{trackingNumber}": {
            "get": {
                "tags": [
                    "Deliveries"
                ],
                "operationId": "trackMyDelivery",
                "summary": "Track own delivery",
                "security": [
                    {
                        "bearerAuth": []
                    }
                ],
                "x-roles": [
                    "customer"
                ],
                "parameters": [
                    {
                        "name": "trackingNumber",
                        "in": "path",
                        "required": true,
                        "schema": {
                            "type": "string"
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
                                        "tracking": {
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
            }
        },
        "/api/deliveries/me/{id}/history": {
            "get": {
                "tags": [
                    "Deliveries"
                ],
                "operationId": "getMyDeliveryHistory",
                "summary": "Get own delivery history",
                "security": [
                    {
                        "bearerAuth": []
                    }
                ],
                "x-roles": [
                    "customer"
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
                                        "deliveryId": {
                                            "type": "string",
                                            "pattern": "^[a-fA-F0-9]{24}$"
                                        },
                                        "trackingNumber": {
                                            "type": "string"
                                        },
                                        "currentStatus": {
                                            "type": "string",
                                            "enum": [
                                                "created",
                                                "assigned",
                                                "in_transit",
                                                "arrived",
                                                "delivered",
                                                "cancelled",
                                                "failed"
                                            ]
                                        },
                                        "totalEvents": {
                                            "type": "integer",
                                            "minimum": 0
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
        "/api/deliveries/me/{id}": {
            "get": {
                "tags": [
                    "Deliveries"
                ],
                "operationId": "getMyDeliveryById",
                "summary": "Get own delivery details",
                "security": [
                    {
                        "bearerAuth": []
                    }
                ],
                "x-roles": [
                    "customer"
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
                                        "delivery": {
                                            "$ref": "#/components/schemas/FleetCustomerDelivery"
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
        "/api/deliveries/tracking/{trackingNumber}": {
            "get": {
                "tags": [
                    "Deliveries"
                ],
                "operationId": "trackDelivery",
                "summary": "Track delivery",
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
                        "name": "trackingNumber",
                        "in": "path",
                        "required": true,
                        "schema": {
                            "type": "string"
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
                                        "tracking": {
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
            }
        },
        "/api/deliveries/{id}/history": {
            "get": {
                "tags": [
                    "Deliveries"
                ],
                "operationId": "getDeliveryHistory",
                "summary": "Get delivery history",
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
                                        "deliveryId": {
                                            "type": "string",
                                            "pattern": "^[a-fA-F0-9]{24}$"
                                        },
                                        "trackingNumber": {
                                            "type": "string"
                                        },
                                        "currentStatus": {
                                            "type": "string",
                                            "enum": [
                                                "created",
                                                "assigned",
                                                "in_transit",
                                                "arrived",
                                                "delivered",
                                                "cancelled",
                                                "failed"
                                            ]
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
        "/api/deliveries/{id}/status": {
            "patch": {
                "tags": [
                    "Deliveries"
                ],
                "operationId": "updateDeliveryStatus",
                "summary": "Update delivery status",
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
                                        "delivery": {
                                            "$ref": "#/components/schemas/FleetDelivery"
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
                                    "status": {
                                        "type": "string",
                                        "enum": [
                                            "created",
                                            "assigned",
                                            "in_transit",
                                            "arrived",
                                            "delivered",
                                            "cancelled",
                                            "failed"
                                        ]
                                    },
                                    "remarks": {
                                        "type": "string",
                                        "maxLength": 500
                                    }
                                },
                                "required": [
                                    "status"
                                ],
                                "additionalProperties": false
                            }
                        }
                    }
                }
            }
        },
        "/api/deliveries/{id}": {
            "get": {
                "tags": [
                    "Deliveries"
                ],
                "operationId": "getDeliveryById",
                "summary": "Get delivery",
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
                                        "delivery": {
                                            "$ref": "#/components/schemas/FleetDelivery"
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
                    "Deliveries"
                ],
                "operationId": "updateDelivery",
                "summary": "Update delivery",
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
                                        "delivery": {
                                            "$ref": "#/components/schemas/FleetDelivery"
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
                                    "customerId": {
                                        "type": "string",
                                        "pattern": "^[a-fA-F0-9]{24}$"
                                    },
                                    "pickupAddress": {
                                        "type": "object",
                                        "properties": {
                                            "contactName": {
                                                "type": "string"
                                            },
                                            "contactPhone": {
                                                "type": "string"
                                            },
                                            "addressLine": {
                                                "type": "string"
                                            },
                                            "city": {
                                                "type": "string"
                                            },
                                            "state": {
                                                "type": "string"
                                            },
                                            "postalCode": {
                                                "type": "string"
                                            },
                                            "country": {
                                                "type": "string",
                                                "enum": [
                                                    "India"
                                                ]
                                            },
                                            "location": {
                                                "type": "object",
                                                "properties": {
                                                    "type": {
                                                        "type": "string",
                                                        "enum": [
                                                            "Point"
                                                        ]
                                                    },
                                                    "coordinates": {
                                                        "type": "array",
                                                        "minItems": 2,
                                                        "maxItems": 2,
                                                        "items": {
                                                            "type": "number"
                                                        },
                                                        "example": [
                                                            76.35,
                                                            10.1
                                                        ],
                                                        "description": "Longitude followed by latitude"
                                                    }
                                                },
                                                "required": [
                                                    "coordinates"
                                                ],
                                                "additionalProperties": false
                                            }
                                        },
                                        "additionalProperties": false
                                    },
                                    "deliveryAddress": {
                                        "type": "object",
                                        "properties": {
                                            "contactName": {
                                                "type": "string"
                                            },
                                            "contactPhone": {
                                                "type": "string"
                                            },
                                            "addressLine": {
                                                "type": "string"
                                            },
                                            "city": {
                                                "type": "string"
                                            },
                                            "state": {
                                                "type": "string"
                                            },
                                            "postalCode": {
                                                "type": "string"
                                            },
                                            "country": {
                                                "type": "string",
                                                "enum": [
                                                    "India"
                                                ]
                                            },
                                            "location": {
                                                "type": "object",
                                                "properties": {
                                                    "type": {
                                                        "type": "string",
                                                        "enum": [
                                                            "Point"
                                                        ]
                                                    },
                                                    "coordinates": {
                                                        "type": "array",
                                                        "minItems": 2,
                                                        "maxItems": 2,
                                                        "items": {
                                                            "type": "number"
                                                        },
                                                        "example": [
                                                            76.35,
                                                            10.1
                                                        ],
                                                        "description": "Longitude followed by latitude"
                                                    }
                                                },
                                                "required": [
                                                    "coordinates"
                                                ],
                                                "additionalProperties": false
                                            }
                                        },
                                        "additionalProperties": false
                                    },
                                    "packageDetails": {
                                        "type": "object",
                                        "properties": {
                                            "description": {
                                                "type": "string"
                                            },
                                            "weightKg": {
                                                "type": "number",
                                                "minimum": 0,
                                                "exclusiveMinimum": true
                                            },
                                            "quantity": {
                                                "type": "integer",
                                                "minimum": 1
                                            },
                                            "isFragile": {
                                                "type": "boolean"
                                            }
                                        },
                                        "additionalProperties": false
                                    },
                                    "scheduledPickupAt": {
                                        "type": "string",
                                        "format": "date-time"
                                    },
                                    "expectedDeliveryAt": {
                                        "type": "string",
                                        "format": "date-time"
                                    },
                                    "priority": {
                                        "type": "string",
                                        "enum": [
                                            "low",
                                            "normal",
                                            "high",
                                            "urgent"
                                        ]
                                    },
                                    "specialInstructions": {
                                        "type": "string"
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
