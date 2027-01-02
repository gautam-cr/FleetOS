const fs = require("node:fs")
const path = require("node:path")

const output = path.join(__dirname, "../docs/paths")

fs.mkdirSync(output, { recursive: true })

const str = { type: "string" }
const bool = { type: "boolean" }
const num = { type: "number", minimum: 0 }
const integer = { type: "integer", minimum: 0 }
const date = { type: "string", format: "date" }
const datetime = { type: "string", format: "date-time" }
const generic = { type: "object" }

const id = {
    type: "string",
    pattern: "^[a-fA-F0-9]{24}$"
}

const enumeration = (...values) => ({
    type: "string",
    enum: values
})

const ref = name => ({
    $ref: `#/components/schemas/${name}`
})

const array = items => ({
    type: "array",
    items
})

const object = (properties, required = [], closed = false) => ({
    type: "object",
    properties,
    ...(required.length ? { required } : {}),
    ...(closed ? { additionalProperties: false } : {})
})

const body = (properties, required = []) =>
    object(properties, required, true)

const admin = ["company_admin"]

const management = [
    "company_admin",
    "dispatcher"
]

const operational = [
    "company_admin",
    "dispatcher",
    "driver"
]

const driverRole = ["driver"]
const customerRole = ["customer"]

const employeeRole = enumeration(
    "dispatcher",
    "driver",
    "customer"
)

const driverStatus = enumeration(
    "available",
    "assigned",
    "on_trip",
    "off_duty",
    "unavailable"
)

const vehicleStatus = enumeration(
    "available",
    "assigned",
    "on_trip",
    "maintenance",
    "unavailable"
)

const deliveryStatus = enumeration(
    "created",
    "assigned",
    "in_transit",
    "arrived",
    "delivered",
    "cancelled",
    "failed"
)

const tripStatus = enumeration(
    "assigned",
    "in_progress",
    "completed",
    "cancelled",
    "failed"
)

const priority = enumeration(
    "low",
    "normal",
    "high",
    "urgent"
)

const vehicleType = enumeration(
    "two_wheeler",
    "three_wheeler",
    "car",
    "van",
    "pickup",
    "mini_truck",
    "truck",
    "heavy_truck"
)

const fuelType = enumeration(
    "petrol",
    "diesel",
    "cng",
    "electric",
    "hybrid",
    "lpg"
)

const remarks = {
    type: "string",
    maxLength: 500
}

const commonQuery = {
    search: str,
    page: {
        type: "integer",
        minimum: 1,
        maximum: 10000,
        default: 1
    },
    limit: {
        type: "integer",
        minimum: 1,
        maximum: 100,
        default: 10
    }
}

const pagination = totalField => object({
    currentPage: integer,
    limit: integer,
    [totalField]: integer,
    totalPages: integer,
    hasNextPage: bool,
    hasPreviousPage: bool
})

const responseRef = name => ({
    $ref: `#/components/responses/${name}`
})

const modules = {}

const createModule = (filename, tag, base, schemas) => {

    const paths = {}

    const add = (
        method,
        endpoint,
        operationId,
        roles,
        summary,
        options = {}
    ) => {

        const url = base + endpoint

        const parameters = [
            ...Array.from(
                url.matchAll(/\{([^}]+)\}/g),
                match => ({
                    name: match[1],
                    in: "path",
                    required: true,
                    schema: match[1] === "trackingNumber"
                        ? str
                        : id
                })
            ),

            ...Object.entries(options.query || {}).map(
                ([name, schema]) => ({
                    name,
                    in: "query",
                    required: false,
                    schema
                })
            )
        ]

        const status = options.status || 200

        const properties = {
            success: {
                type: "boolean",
                example: true
            },
            ...(options.message ? { message: str } : {}),
            ...options.response
        }

        const operation = {
            tags: [tag],
            operationId,
            summary,

            security: [
                { bearerAuth: [] }
            ],

            "x-roles": roles,

            ...(parameters.length ? { parameters } : {}),

            responses: {
                [status]: {
                    description: "Successful response",
                    content: {
                        "application/json": {
                            schema: object(
                                properties,
                                ["success"]
                            )
                        }
                    }
                },

                400: responseRef("BadRequest"),
                401: responseRef("Unauthorized"),
                403: responseRef("Forbidden"),
                404: responseRef("NotFound"),
                409: responseRef("Conflict"),
                429: responseRef("RateLimited"),
                500: responseRef("InternalError"),
                503: responseRef("ServiceUnavailable")
            }
        }

        if (options.body) {

            operation.requestBody = {
                required: options.bodyRequired !== false,

                content: {
                    "application/json": {
                        schema: options.body
                    }
                }
            }

            operation.responses[413] =
                responseRef("PayloadTooLarge")

            operation.responses[415] =
                responseRef("UnsupportedMediaType")
        }

        paths[url] = {
            ...paths[url],
            [method]: operation
        }
    }

    modules[filename] = { schemas, paths }

    return add
}


// ==================================================
// EMPLOYEE DOCUMENTATION
// ==================================================

const employeeFields = {
    name: str,
    email: { type: "string", format: "email" },
    phone: str,
    role: employeeRole
}

const users = createModule(
    "userPaths.js",
    "Employees",
    "/api/users",
    {
        FleetEmployee: object({
            _id: id,
            companyId: id,
            ...employeeFields,
            isActive: bool,
            createdAt: datetime,
            updatedAt: datetime
        })
    }
)

const userResult = {
    user: ref("FleetEmployee")
}

users("post", "", "createUser", admin, "Create employee", {
    status: 201,
    message: true,

    body: body({
        ...employeeFields,
        password: {
            type: "string",
            format: "password",
            writeOnly: true
        }
    }, ["name", "email", "phone", "role", "password"]),

    response: userResult
})

users("get", "", "getAllUsers", admin, "List employees", {
    query: {
        ...commonQuery,
        role: employeeRole,
        isActive: bool,
        sort: enumeration(
            "newest", "oldest", "name_asc", "name_desc"
        )
    },

    response: {
        count: integer,
        users: array(ref("FleetEmployee")),
        pagination: pagination("totalUsers")
    }
})

users("get", "/{id}", "getUserById", admin,
    "Get employee", {
        response: userResult
    }
)

users("patch", "/{id}", "updateUser", admin,
    "Update employee", {
        message: true,
        body: body({ name: str, phone: str }),
        response: userResult
    }
)

users("patch", "/{id}/role", "updateUserRole", admin,
    "Update employee role", {
        message: true,
        body: body({ role: employeeRole }, ["role"]),
        response: userResult
    }
)

users("patch", "/{id}/activate", "activateUser", admin,
    "Activate employee", {
        message: true,
        response: userResult
    }
)

users("patch", "/{id}/deactivate", "deactivateUser", admin,
    "Deactivate employee", {
        message: true,
        response: userResult
    }
)


// ==================================================
// DRIVER DOCUMENTATION
// ==================================================

const driverFields = {
    userId: id,
    licenseNumber: str,
    licenseExpiry: date,
    licenseCategories: {
        type: "array",
        items: str,
        minItems: 1,
        maxItems: 10
    },
    joiningDate: date
}

const licenseStatus = object({
    status: enumeration("valid", "expired", "expiring_soon"),
    daysRemaining: { type: "integer" },
    isValid: bool
})

const drivers = createModule(
    "driverPaths.js",
    "Drivers",
    "/api/drivers",
    {
        FleetDriver: object({
            ...driverFields,
            _id: id,
            companyId: id,
            userId: {
                oneOf: [
                    id,
                    ref("FleetEmployee")
                ]
            },
            licenseExpiry: datetime,
            joiningDate: datetime,
            availabilityStatus: driverStatus
        }),

        FleetLicenseStatus: licenseStatus
    }
)

const driverResult = {
    driver: ref("FleetDriver")
}

const driverAvailability = body({
    availabilityStatus: enumeration(
        "available", "off_duty", "unavailable"
    )
}, ["availabilityStatus"])

drivers("post", "", "createDriver", admin,
    "Create driver profile", {
        status: 201,
        message: true,
        body: body(driverFields, Object.keys(driverFields)),
        response: driverResult
    }
)

drivers("get", "", "getAllDrivers", management,
    "List company drivers", {

        query: {
            ...commonQuery,
            availabilityStatus: driverStatus,
            licenseStatus: enumeration(
                "valid", "expired", "expiring_soon"
            ),
            isActive: bool,
            sort: enumeration(
                "newest", "oldest", "name_asc",
                "name_desc", "expiry_asc", "expiry_desc"
            )
        },

        response: {
            count: integer,
            drivers: array(ref("FleetDriver")),
            pagination: pagination("totalDrivers")
        }
    }
)

drivers("get", "/me", "getOwnDriverProfile", driverRole,
    "Get own driver profile", {

        response: {
            ...driverResult,
            licenseStatus: ref("FleetLicenseStatus")
        }
    }
)

drivers("patch", "/me/availability",
    "updateOwnDriverAvailability", driverRole,
    "Update own availability", {
        message: true,
        body: driverAvailability,
        response: driverResult
    }
)

drivers("get", "/{id}/license", "getDriverLicense",
    management, "Get driver license", {

        response: {
            license: object({
                driverId: id,
                licenseNumber: str,
                licenseExpiry: datetime,
                licenseCategories: array(str),
                licenseStatus: ref("FleetLicenseStatus")
            })
        }
    }
)

drivers("patch", "/{id}/license", "updateDriverLicense",
    admin, "Update driver license", {

        message: true,

        body: body({
            licenseNumber: str,
            licenseExpiry: date
        }),

        response: {
            ...driverResult,
            licenseStatus: ref("FleetLicenseStatus")
        }
    }
)

drivers("patch", "/{id}/availability",
    "updateDriverAvailability", management,
    "Update driver availability", {
        message: true,
        body: driverAvailability,
        response: driverResult
    }
)

drivers("get", "/{id}", "getDriverById",
    management, "Get driver", {
        response: driverResult
    }
)

drivers("patch", "/{id}", "updateDriver",
    admin, "Update driver profile", {

        message: true,

        body: body({
            joiningDate: date,
            licenseCategories: driverFields.licenseCategories
        }),

        response: driverResult
    }
)


// ==================================================
// VEHICLE DOCUMENTATION
// ==================================================

const vehicleFields = {
    registrationNumber: str,
    vehicleType,
    manufacturer: str,
    model: str,
    manufacturingYear: { type: "integer" },
    fuelType,
    chassisNumber: str,
    engineNumber: str,
    loadCapacityKg: num,
    odometerKm: num
}

const documentFields = {}

for (const name of [
    "registrationCertificate",
    "insurance",
    "fitnessCertificate",
    "permit",
    "pollutionCertificate"
]) {

    documentFields[name] = body({
        documentNumber: str,
        expiryDate: date
    })
}

const vehicles = createModule(
    "vehiclePaths.js",
    "Vehicles",
    "/api/vehicles",
    {
        FleetVehicle: object({
            _id: id,
            companyId: id,
            ...vehicleFields,
            availabilityStatus: vehicleStatus,
            assignedDriver: {
                ...id,
                nullable: true
            },
            isActive: bool,
            documents: generic,
            documentSummary: generic
        })
    }
)

const vehicleResult = {
    vehicle: ref("FleetVehicle")
}

vehicles("post", "", "createVehicle", admin,
    "Register vehicle", {

        status: 201,
        message: true,

        body: body(vehicleFields, [
            "registrationNumber",
            "vehicleType",
            "manufacturer",
            "model",
            "manufacturingYear",
            "fuelType",
            "loadCapacityKg"
        ]),

        response: vehicleResult
    }
)

vehicles("get", "", "getAllVehicles", management,
    "List vehicles", {

        query: {
            ...commonQuery,
            vehicleType,
            fuelType,
            availabilityStatus: vehicleStatus,
            documentStatus: enumeration(
                "valid", "missing", "expired", "expiring_soon"
            ),
            isAssigned: bool,
            isActive: bool,
            sort: enumeration(
                "newest", "oldest",
                "registration_asc", "registration_desc",
                "odometer_asc", "odometer_desc",
                "capacity_asc", "capacity_desc"
            )
        },

        response: {
            count: integer,
            vehicles: array(ref("FleetVehicle")),
            pagination: pagination("totalVehicles")
        }
    }
)

vehicles("get", "/{id}/documents", "getVehicleDocuments",
    management, "Get vehicle documents", {
        response: { documentSummary: generic }
    }
)

vehicles("patch", "/{id}/documents", "updateVehicleDocuments",
    admin, "Update vehicle documents", {
        message: true,
        body: body(documentFields),
        response: {
            ...vehicleResult,
            documentSummary: generic
        }
    }
)

vehicles("patch", "/{id}/availability",
    "updateVehicleAvailability", management,
    "Update vehicle availability", {

        message: true,

        body: body({
            availabilityStatus: enumeration(
                "available", "maintenance", "unavailable"
            )
        }, ["availabilityStatus"]),

        response: {
            ...vehicleResult,
            documentSummary: generic
        }
    }
)

vehicles("patch", "/{id}/assign-driver", "assignDriver",
    management, "Assign driver", {
        message: true,
        body: body({ driverId: id }, ["driverId"]),
        response: {
            ...vehicleResult,
            driver: ref("FleetDriver")
        }
    }
)

vehicles("patch", "/{id}/unassign-driver", "unassignDriver",
    management, "Unassign driver", {
        message: true,
        response: {
            ...vehicleResult,
            previousDriverId: id
        }
    }
)

vehicles("get", "/{id}", "getVehicleById",
    management, "Get vehicle", {
        response: vehicleResult
    }
)

vehicles("patch", "/{id}", "updateVehicle", admin,
    "Update vehicle", {
        message: true,
        body: body(vehicleFields),
        response: vehicleResult
    }
)


// ==================================================
// DELIVERY DOCUMENTATION
// ==================================================

const location = body({
    type: enumeration("Point"),
    coordinates: {
        type: "array",
        minItems: 2,
        maxItems: 2,
        items: { type: "number" },
        example: [76.35, 10.1],
        description: "Longitude followed by latitude"
    }
}, ["coordinates"])

const addressFields = {
    contactName: str,
    contactPhone: str,
    addressLine: str,
    city: str,
    state: str,
    postalCode: str,
    country: enumeration("India"),
    location
}

const address = body(addressFields, [
    "contactName",
    "contactPhone",
    "addressLine",
    "city",
    "postalCode"
])

const packageFields = {
    description: str,
    weightKg: {
        type: "number",
        minimum: 0,
        exclusiveMinimum: true
    },
    quantity: {
        type: "integer",
        minimum: 1
    },
    isFragile: bool
}

const deliveryFields = {
    customerId: id,
    pickupAddress: address,
    deliveryAddress: address,
    packageDetails: body(packageFields, [
        "description", "weightKg", "quantity"
    ]),
    scheduledPickupAt: datetime,
    expectedDeliveryAt: datetime,
    priority,
    specialInstructions: str
}

const deliveries = createModule(
    "deliveryPaths.js",
    "Deliveries",
    "/api/deliveries",
    {
        FleetDelivery: object({
            _id: id,
            companyId: id,
            trackingNumber: str,
            ...deliveryFields,

            customerId: {
                oneOf: [
                    id,
                    ref("FleetEmployee")
                ]
            },

            status: deliveryStatus
        }),

        FleetCustomerDelivery: object({
            deliveryId: id,
            trackingNumber: str,
            status: deliveryStatus,
            statusMessage: str,
            priority,
            origin: generic,
            destination: generic,
            scheduledPickupAt: datetime,
            expectedDeliveryAt: datetime,
            actualTimestamps: generic
        })
    }
)

const deliveryQuery = {
    ...commonQuery,
    status: deliveryStatus,
    priority,
    pickupFrom: date,
    pickupTo: date,
    sort: enumeration(
        "newest", "oldest",
        "pickup_asc", "pickup_desc",
        "delivery_asc", "delivery_desc",
        "weight_asc", "weight_desc"
    )
}

const deliveryResult = {
    delivery: ref("FleetDelivery")
}

deliveries("post", "", "createDelivery", management,
    "Create delivery order", {

        status: 201,
        message: true,

        body: body(deliveryFields, [
            "customerId",
            "pickupAddress",
            "deliveryAddress",
            "packageDetails",
            "scheduledPickupAt",
            "expectedDeliveryAt"
        ]),

        response: deliveryResult
    }
)

deliveries("get", "", "getAllDeliveries", management,
    "List company deliveries", {

        query: {
            ...deliveryQuery,
            customerId: id,
            driverId: id,
            vehicleId: id,
            isAssigned: bool
        },

        response: {
            count: integer,
            deliveries: array(ref("FleetDelivery")),
            pagination: pagination("totalDeliveries")
        }
    }
)

deliveries("get", "/me", "getMyDeliveries", customerRole,
    "List own deliveries", {
        query: deliveryQuery,

        response: {
            count: integer,
            deliveries: array(ref("FleetCustomerDelivery")),
            pagination: pagination("totalDeliveries")
        }
    }
)

deliveries("get", "/me/tracking/{trackingNumber}",
    "trackMyDelivery", customerRole, "Track own delivery", {
        response: { tracking: generic }
    }
)

deliveries("get", "/me/{id}/history", "getMyDeliveryHistory",
    customerRole, "Get own delivery history", {

        response: {
            deliveryId: id,
            trackingNumber: str,
            currentStatus: deliveryStatus,
            totalEvents: integer
        }
    }
)

deliveries("get", "/me/{id}", "getMyDeliveryById",
    customerRole, "Get own delivery details", {
        response: {
            delivery: ref("FleetCustomerDelivery")
        }
    }
)

deliveries("get", "/tracking/{trackingNumber}",
    "trackDelivery", management, "Track delivery", {
        response: { tracking: generic }
    }
)

deliveries("get", "/{id}/history", "getDeliveryHistory",
    management, "Get delivery history", {
        response: {
            deliveryId: id,
            trackingNumber: str,
            currentStatus: deliveryStatus
        }
    }
)

deliveries("patch", "/{id}/status", "updateDeliveryStatus",
    management, "Update delivery status", {

        message: true,

        body: body({
            status: deliveryStatus,
            remarks
        }, ["status"]),

        response: deliveryResult
    }
)

deliveries("get", "/{id}", "getDeliveryById",
    management, "Get delivery", {
        response: deliveryResult
    }
)

deliveries("patch", "/{id}", "updateDelivery",
    management, "Update delivery", {

        message: true,

        body: body({
            ...deliveryFields,
            pickupAddress: body(addressFields),
            deliveryAddress: body(addressFields),
            packageDetails: body(packageFields)
        }),

        response: deliveryResult
    }
)


// ==================================================
// TRIP DOCUMENTATION
// ==================================================

const dispatchFields = {
    driverId: id,
    vehicleId: id,
    deliveryIds: {
        type: "array",
        items: id,
        minItems: 1,
        maxItems: 50,
        uniqueItems: true
    },
    scheduledStartAt: datetime,
    expectedEndAt: datetime,
    notes: str
}

const dispatchBody = body(dispatchFields, [
    "driverId",
    "vehicleId",
    "deliveryIds",
    "scheduledStartAt",
    "expectedEndAt"
])

const trips = createModule(
    "tripPaths.js",
    "Trips",
    "/api/trips",
    {
        FleetTrip: object({
            _id: id,
            companyId: id,
            tripNumber: str,

            ...dispatchFields,

            driverId: {
                oneOf: [id, ref("FleetDriver")]
            },

            vehicleId: {
                oneOf: [id, ref("FleetVehicle")]
            },

            deliveryIds: array({
                oneOf: [id, ref("FleetDelivery")]
            }),

            status: tripStatus,
            isActive: bool,
            totalWeightKg: num,
            vehicleCapacityKg: num,
            startOdometerKm: {
                ...num,
                nullable: true
            },
            endOdometerKm: {
                ...num,
                nullable: true
            },
            loadSummary: generic,
            tripMetrics: generic,
            statusHistory: array(generic)
        })
    }
)

const tripResult = {
    trip: ref("FleetTrip")
}

const tripQuery = {
    ...commonQuery,
    status: tripStatus,
    isActive: bool,
    sort: enumeration(
        "newest", "oldest",
        "start_asc", "start_desc",
        "end_asc", "end_desc",
        "weight_asc", "weight_desc"
    )
}

trips("post", "/validate-dispatch", "validateDispatch",
    management, "Validate dispatch eligibility", {
        message: true,
        body: dispatchBody,
        response: { eligibility: generic }
    }
)

trips("post", "", "createTrip", management,
    "Create trip and reserve resources", {
        status: 201,
        message: true,
        body: dispatchBody,
        response: {
            ...tripResult,
            reservationSummary: generic
        }
    }
)

trips("get", "", "getAllTrips", management,
    "List company trips", {

        message: true,

        query: {
            ...tripQuery,
            driverId: id,
            vehicleId: id,
            deliveryId: id
        },

        response: {
            trips: array(ref("FleetTrip")),
            pagination: pagination("totalTrips")
        }
    }
)

trips("get", "/me", "getMyTrips", driverRole,
    "List own trips", {
        message: true,
        query: tripQuery,
        response: {
            driverId: id,
            availabilityStatus: driverStatus,
            trips: array(ref("FleetTrip")),
            pagination: pagination("totalTrips")
        }
    }
)

trips("get", "/me/active", "getMyActiveTrip", driverRole,
    "Get own active trip", {
        message: true,
        response: {
            driverId: id,
            availabilityStatus: driverStatus,
            hasActiveTrip: bool,
            trip: {
                type: "object",
                nullable: true,
                additionalProperties: true
            }
        }
    }
)

trips("get", "/me/{id}", "getMyTripById",
    driverRole, "Get own trip details", {
        message: true,
        response: tripResult
    }
)

trips("patch", "/{id}/start", "startTrip",
    operational, "Start trip", {

        message: true,

        body: body({
            startOdometerKm: num,
            remarks
        }, ["startOdometerKm"]),

        response: {
            ...tripResult,
            executionSummary: generic
        }
    }
)

for (const [endpoint, operationId, summary] of [
    ["pickup", "pickupDelivery", "Pickup delivery"],
    ["arrive", "arriveDelivery", "Record arrival"],
    ["complete", "completeDelivery", "Complete delivery"]
]) {

    trips(
        "patch",
        `/{id}/deliveries/{deliveryId}/${endpoint}`,
        operationId,
        operational,
        summary,
        {
            message: true,
            body: body({ remarks }),
            bodyRequired: false,

            response: {
                tripId: id,
                tripNumber: str,
                tripStatus,
                delivery: ref("FleetDelivery"),

                ...(endpoint === "pickup"
                    ? { pickupSummary: generic }
                    : { deliveryProgress: generic })
            }
        }
    )
}

trips("patch", "/{id}/complete", "completeTrip",
    operational, "Complete trip and release resources", {

        message: true,

        body: body({
            endOdometerKm: num,
            remarks
        }, ["endOdometerKm"]),

        response: {
            ...tripResult,
            completionSummary: generic
        }
    }
)

trips("patch", "/{id}/cancel", "cancelTrip",
    management, "Cancel trip and release resources", {

        message: true,

        body: body({
            reason: str,
            remarks
        }, ["reason"]),

        response: {
            ...tripResult,
            cancellationSummary: generic
        }
    }
)

trips("patch", "/{id}/fail", "failTrip",
    management, "Fail trip and release resources", {

        message: true,

        body: body({
            reason: str,
            endOdometerKm: num,
            remarks
        }, ["reason"]),

        response: {
            ...tripResult,
            failureSummary: generic
        }
    }
)

trips("get", "/{id}", "getTripById",
    management, "Get trip details", {
        message: true,
        response: tripResult
    }
)


// ==================================================
// WRITE MISSING DOCUMENTATION FILES
// ==================================================

let totalOperations = 0

for (const [filename, moduleData] of Object.entries(modules)) {

    const destination = path.join(output, filename)

    const operations = Object.values(moduleData.paths)
        .reduce(
            (total, methods) =>
                total + Object.keys(methods).length,
            0
        )

    totalOperations += operations

    if (fs.existsSync(destination)) {

        console.log(`[SKIP] ${filename} already exists`)

        continue
    }

    fs.writeFileSync(
        destination,
        "module.exports = " +
        JSON.stringify(moduleData, null, 4) +
        "\n",
        { flag: "wx" }
    )

    console.log(
        `[CREATED] ${filename} - ${operations} operations`
    )
}

console.log(`\nFleet documentation: ${totalOperations} operations`)
console.log("Recovery completed successfully")