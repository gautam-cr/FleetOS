const mongoose = require("mongoose")

const { Schema } = mongoose

// ==================== VALIDATION HELPERS ====================

const isNonNegativeNumber = value => {

    return typeof value === "number" &&
        Number.isFinite(value) &&
        value >= 0
}

const isValidPosition = position => {

    return Array.isArray(position) &&
        position.length === 2 &&
        position.every(Number.isFinite) &&
        position[0] >= -180 &&
        position[0] <= 180 &&
        position[1] >= -90 &&
        position[1] <= 90
}

// ==================== GEOJSON POINT ====================

const pointSchema = new Schema({

    type: {
        type: String,
        enum: ["Point"],
        default: "Point",
        required: true
    },

    coordinates: {
        type: [Number],
        required: true,
        default: undefined,
        validate: {
            validator: isValidPosition,
            message: "Invalid geographic coordinates"
        }
    }

}, {
    _id: false
})

// ==================== ROUTE GEOMETRY ====================

const lineStringSchema = new Schema({

    type: {
        type: String,
        enum: ["LineString"],
        default: "LineString",
        required: true
    },

    coordinates: {
        type: [[Number]],
        required: true,
        default: undefined,
        validate: {
            validator: coordinates =>
                Array.isArray(coordinates) &&
                coordinates.length >= 2 &&
                coordinates.length <= 100000 &&
                coordinates.every(isValidPosition),

            message: "Invalid route geometry"
        }
    }

}, {
    _id: false
})

// ==================== ROUTE WAYPOINT ====================

const waypointSchema = new Schema({

    sequence: {
        type: Number,
        required: true,
        min: 0,
        validate: Number.isSafeInteger
    },

    waypointType: {
        type: String,
        required: true,
        enum: [
            "start",
            "pickup",
            "delivery",
            "end"
        ]
    },

    deliveryId: {
        type: Schema.Types.ObjectId,
        ref: "Delivery",
        default: null,
        required: function () {
            return ["pickup", "delivery"]
                .includes(this.waypointType)
        }
    },

    requestedLocation: {
        type: pointSchema,
        required: true
    },

    snappedLocation: {
        type: pointSchema,
        required: true
    },

    snapDistanceMeters: {
        type: Number,
        required: true,
        validate: isNonNegativeNumber
    },

    estimatedServiceSeconds: {
        type: Number,
        default: 0,
        validate: isNonNegativeNumber
    },

    name: {
        type: String,
        trim: true,
        maxlength: 300,
        default: ""
    }

}, {
    _id: false
})

// ==================== ROUTE LEG ====================

const routeLegSchema = new Schema({

    legNumber: {
        type: Number,
        required: true,
        min: 1,
        validate: Number.isSafeInteger
    },

    fromWaypointIndex: {
        type: Number,
        required: true,
        min: 0,
        validate: Number.isSafeInteger
    },

    toWaypointIndex: {
        type: Number,
        required: true,
        min: 1,
        validate: Number.isSafeInteger
    },

    distanceMeters: {
        type: Number,
        required: true,
        validate: isNonNegativeNumber
    },

    durationSeconds: {
        type: Number,
        required: true,
        validate: isNonNegativeNumber
    }

}, {
    _id: false
})

// ==================== OPTIMIZATION DETAILS ====================

const optimizationSchema = new Schema({

    isOptimized: {
        type: Boolean,
        default: false
    },

    algorithm: {
        type: String,
        enum: [
            "none",
            "nearest_neighbor",
            "nearest_neighbor_2opt"
        ],
        default: "none"
    },

    originalDistanceMeters: {
        type: Number,
        default: null,
        validate: value =>
            value === null ||
            isNonNegativeNumber(value)
    },

    originalDurationSeconds: {
        type: Number,
        default: null,
        validate: value =>
            value === null ||
            isNonNegativeNumber(value)
    }

}, {
    _id: false
})

// ==================== TRIP ROUTE MODEL ====================

const tripRouteSchema = new Schema({

    companyId: {
        type: Schema.Types.ObjectId,
        ref: "Company",
        required: true,
        immutable: true
    },

    tripId: {
        type: Schema.Types.ObjectId,
        ref: "Trip",
        required: true,
        immutable: true
    },

    driverId: {
        type: Schema.Types.ObjectId,
        ref: "Driver",
        required: true,
        immutable: true
    },

    vehicleId: {
        type: Schema.Types.ObjectId,
        ref: "Vehicle",
        required: true,
        immutable: true
    },

    version: {
        type: Number,
        required: true,
        min: 1,
        validate: Number.isSafeInteger,
        immutable: true
    },

    isCurrent: {
        type: Boolean,
        default: true,
        required: true
    },

    generationType: {
        type: String,
        enum: [
            "initial",
            "manual_recalculation",
            "automatic_recalculation"
        ],
        default: "initial",
        required: true
    },

    previousRouteId: {
        type: Schema.Types.ObjectId,
        ref: "TripRoute",
        default: null
    },

    provider: {
        type: String,
        enum: ["osrm"],
        default: "osrm",
        required: true
    },

    profile: {
        type: String,
        enum: ["driving"],
        default: "driving",
        required: true
    },

    waypoints: {
        type: [waypointSchema],
        required: true,
        default: undefined,
        validate: {
            validator: waypoints =>
                Array.isArray(waypoints) &&
                waypoints.length >= 2 &&
                waypoints.length <= 100,

            message: "Invalid route waypoint count"
        }
    },

    legs: {
        type: [routeLegSchema],
        required: true,
        default: undefined
    },

    geometry: {
        type: lineStringSchema,
        required: true
    },

    distanceMeters: {
        type: Number,
        required: true,
        validate: isNonNegativeNumber
    },

    durationSeconds: {
        type: Number,
        required: true,
        validate: isNonNegativeNumber
    },

    optimization: {
        type: optimizationSchema,
        default: () => ({})
    },

    calculatedAt: {
        type: Date,
        required: true
    },

    createdBy: {
        type: Schema.Types.ObjectId,
        ref: "User",
        default: null
    }

}, {
    timestamps: true,
    optimisticConcurrency: true
})

// ==================== CROSS-FIELD VALIDATION ====================

tripRouteSchema.pre("validate", function () {

    if (
        !Array.isArray(this.waypoints) ||
        this.waypoints.length < 2
    ) {
        return
    }

    const waypoints = this.waypoints

    // Waypoint sequence must start from zero

    if (
        !waypoints.every(
            (waypoint, index) =>
                waypoint.sequence === index
        )
    ) {
        this.invalidate(
            "waypoints",
            "Waypoint sequence must be continuous"
        )
    }

    // Route must start with a start waypoint

    if (waypoints[0].waypointType !== "start") {
        this.invalidate(
            "waypoints",
            "First waypoint must be a start waypoint"
        )
    }

    // Start and end cannot appear in the middle

    const invalidPosition = waypoints.some(
        (waypoint, index) =>
            (
                waypoint.waypointType === "start" &&
                index !== 0
            ) ||
            (
                waypoint.waypointType === "end" &&
                index !== waypoints.length - 1
            )
    )

    if (invalidPosition) {
        this.invalidate(
            "waypoints",
            "Invalid start or end waypoint position"
        )
    }

    // Validate delivery references

    for (const waypoint of waypoints) {

        if (
            ["start", "end"].includes(
                waypoint.waypointType
            ) &&
            waypoint.deliveryId !== null
        ) {
            this.invalidate(
                "waypoints",
                "Start and end cannot reference deliveries"
            )
        }
    }

    // Number of legs must equal waypoints minus one

    if (
        !Array.isArray(this.legs) ||
        this.legs.length !== waypoints.length - 1
    ) {
        this.invalidate(
            "legs",
            "Route leg count must equal waypoint count minus one"
        )
    }
    else {

        const validLegs = this.legs.every(
            (leg, index) =>
                leg.legNumber === index + 1 &&
                leg.fromWaypointIndex === index &&
                leg.toWaypointIndex === index + 1
        )

        if (!validLegs) {
            this.invalidate(
                "legs",
                "Invalid route leg sequence"
            )
        }
    }

    // Validate route version history

    if (this.version === 1) {

        if (
            this.generationType !== "initial" ||
            this.previousRouteId !== null
        ) {
            this.invalidate(
                "version",
                "Invalid initial route version"
            )
        }
    }
    else if (this.version > 1) {

        if (
            !this.previousRouteId ||
            this.generationType === "initial"
        ) {
            this.invalidate(
                "version",
                "Recalculated route requires a previous route"
            )
        }
    }

    // Manual route generation requires a user

    if (
        this.generationType !==
            "automatic_recalculation" &&
        !this.createdBy
    ) {
        this.invalidate(
            "createdBy",
            "Route creator is required"
        )
    }

    // Validate optimization configuration

    if (this.optimization) {

        const {
            isOptimized,
            algorithm,
            originalDistanceMeters,
            originalDurationSeconds
        } = this.optimization

        if (isOptimized) {

            if (
                algorithm === "none" ||
                originalDistanceMeters === null ||
                originalDurationSeconds === null
            ) {
                this.invalidate(
                    "optimization",
                    "Invalid optimization details"
                )
            }
        }
        else if (algorithm !== "none") {

            this.invalidate(
                "optimization",
                "Non-optimized route cannot specify an algorithm"
            )
        }
    }
})

// ==================== DATABASE INDEXES ====================

// Unique version for each trip

tripRouteSchema.index(
    {
        companyId: 1,
        tripId: 1,
        version: -1
    },
    {
        unique: true,
        name: "unique_trip_route_version"
    }
)

// Only one current route per trip

tripRouteSchema.index(
    {
        companyId: 1,
        tripId: 1
    },
    {
        unique: true,
        partialFilterExpression: {
            isCurrent: true
        },
        name: "unique_current_trip_route"
    }
)

// Vehicle route history

tripRouteSchema.index(
    {
        companyId: 1,
        vehicleId: 1,
        calculatedAt: -1
    },
    {
        name: "vehicle_route_history"
    }
)

// Driver route history

tripRouteSchema.index(
    {
        companyId: 1,
        driverId: 1,
        calculatedAt: -1
    },
    {
        name: "driver_route_history"
    }
)

// Company route history

tripRouteSchema.index(
    {
        companyId: 1,
        calculatedAt: -1
    },
    {
        name: "company_route_history"
    }
)

// Geographic route queries

tripRouteSchema.index(
    {
        companyId: 1,
        geometry: "2dsphere"
    },
    {
        name: "company_route_geospatial"
    }
)

module.exports = mongoose.model(
    "TripRoute",
    tripRouteSchema
)