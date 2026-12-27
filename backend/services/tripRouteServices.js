const mongoose = require("mongoose")

const Trip = require("../models/tripModel")
const Delivery = require("../models/deliveryModel")
const TripRoute = require("../models/tripRouteModel")
const User = require("../models/userModel")
const Company = require("../models/companyModel")

const createError = require("../utils/createError")
const routingConfig = require("../config/routing")

const {
    validateCoordinate
} = require("../utils/routingValidationUtils")

const {
    optimizeMultiStopRouteService
} = require("./routeOptimizationServices")

// ==================== VALIDATE TRIP ID ====================

const validateTripId = tripId => {

    if (!mongoose.isObjectIdOrHexString(tripId)) {
        throw createError("Invalid trip ID", 400)
    }
}

// ==================== VALIDATE GENERATION REQUEST ====================

const validateGenerationRequest = data => {

    if (
        !data ||
        typeof data !== "object" ||
        Array.isArray(data)
    ) {
        throw createError("Invalid request body", 400)
    }

    const allowedFields = [
        "startLocation",
        "endLocation",
        "objective",
        "pickupServiceSeconds",
        "deliveryServiceSeconds"
    ]

    if (
        Object.keys(data).some(
            field => !allowedFields.includes(field)
        )
    ) {
        throw createError(
            "Invalid route generation fields",
            400
        )
    }

    const startLocation = validateCoordinate(
        data.startLocation
    )

    const endLocation =
        data.endLocation === undefined ||
        data.endLocation === null
            ? null
            : validateCoordinate(data.endLocation)

    const objective =
        data.objective === undefined
            ? "duration"
            : data.objective

    if (!["distance", "duration"].includes(objective)) {
        throw createError(
            "Invalid optimization objective",
            400
        )
    }

    const pickupServiceSeconds =
        data.pickupServiceSeconds === undefined
            ? 300
            : data.pickupServiceSeconds

    const deliveryServiceSeconds =
        data.deliveryServiceSeconds === undefined
            ? 300
            : data.deliveryServiceSeconds

    for (
        const duration of [
            pickupServiceSeconds,
            deliveryServiceSeconds
        ]
    ) {

        if (
            !Number.isSafeInteger(duration) ||
            duration < 0 ||
            duration > 86400
        ) {
            throw createError(
                "Invalid service duration",
                400
            )
        }
    }

    return {
        startLocation,
        endLocation,
        objective,
        pickupServiceSeconds,
        deliveryServiceSeconds
    }
}

// ==================== VERIFY MANAGEMENT ACCOUNT ====================

const verifyManagementAccount = async (
    companyId, userId, session = null
) => {

    const company = await Company.findOne({
        _id: companyId,
        isActive: true
    }).session(session).lean()

    if (!company) {
        throw createError(
            "Company is unavailable",
            403
        )
    }

    const user = await User.findOne({
        _id: userId,
        companyId,
        isActive: true,
        role: {
            $in: [
                "company_admin",
                "dispatcher"
            ]
        }
    }).session(session).lean()

    if (!user) {
        throw createError(
            "Route generation access denied",
            403
        )
    }
}

// ==================== GET COMPANY TRIP ====================

const getCompanyTrip = async (
    companyId, tripId, session = null
) => {

    validateTripId(tripId)

    const trip = await Trip.findOne({
        _id: tripId,
        companyId
    }).session(session).lean()

    if (!trip) {
        throw createError("Trip not found", 404)
    }

    return trip
}

// ==================== VERIFY TRIP ELIGIBILITY ====================

const verifyTripEligibility = trip => {

    if (
        trip.status !== "assigned" ||
        trip.isActive !== true ||
        trip.startedAt
    ) {
        throw createError(
            "Routes can only be generated for assigned trips that have not started",
            409
        )
    }

    if (
        !Array.isArray(trip.deliveryIds) ||
        trip.deliveryIds.length === 0
    ) {
        throw createError(
            "Trip has no assigned deliveries",
            409
        )
    }
}

// ==================== GET ASSIGNED DELIVERIES ====================

const getTripDeliveries = async (
    companyId, trip, session = null
) => {

    const deliveries = await Delivery.find({

        _id: {
            $in: trip.deliveryIds
        },

        companyId,

        assignedDriver: trip.driverId,
        assignedVehicle: trip.vehicleId,

        status: "assigned"

    }).session(session).lean()

    if (
        deliveries.length !==
        trip.deliveryIds.length
    ) {
        throw createError(
            "Trip delivery assignments are inconsistent",
            409
        )
    }

    const deliveryMap = new Map(
        deliveries.map(delivery => [
            String(delivery._id),
            delivery
        ])
    )

    return trip.deliveryIds.map(
        deliveryId =>
            deliveryMap.get(String(deliveryId))
    )
}

// ==================== EXTRACT ADDRESS COORDINATES ====================

const getAddressCoordinate = (
    address, deliveryId, addressType
) => {

    const location = address?.location

    if (
        location?.type !== "Point" ||
        !Array.isArray(location.coordinates) ||
        location.coordinates.length !== 2
    ) {
        throw createError(
            `${addressType} coordinates missing for delivery ${deliveryId}`,
            400
        )
    }

    return validateCoordinate({
        latitude: location.coordinates[1],
        longitude: location.coordinates[0]
    })
}

// ==================== BUILD ROUTE STOPS ====================

const buildRouteStops = (
    deliveries, options
) => {

    const stops = [

        {
            waypointType: "start",

            ...options.startLocation,

            estimatedServiceSeconds: 0
        }
    ]

    for (const delivery of deliveries) {

        const deliveryId = String(delivery._id)

        const pickupLocation =
            getAddressCoordinate(
                delivery.pickupAddress,
                deliveryId,
                "Pickup"
            )

        const deliveryLocation =
            getAddressCoordinate(
                delivery.deliveryAddress,
                deliveryId,
                "Delivery"
            )

        stops.push({

            waypointType: "pickup",
            deliveryId,

            ...pickupLocation,

            estimatedServiceSeconds:
                options.pickupServiceSeconds
        })

        stops.push({

            waypointType: "delivery",
            deliveryId,

            ...deliveryLocation,

            estimatedServiceSeconds:
                options.deliveryServiceSeconds
        })
    }

    if (options.endLocation) {

        stops.push({

            waypointType: "end",

            ...options.endLocation,

            estimatedServiceSeconds: 0
        })
    }

    if (stops.length > routingConfig.maxWaypoints) {

        throw createError(
            `Route exceeds maximum ${routingConfig.maxWaypoints} waypoints`,
            400
        )
    }

    return stops
}

// ==================== ROUTE SNAPSHOT ====================

const createTripSnapshot = (
    trip, deliveries, options
) => {

    return JSON.stringify({

        tripId: String(trip._id),

        driverId: String(trip.driverId),

        vehicleId: String(trip.vehicleId),

        version: trip.__v,

        deliveryIds: trip.deliveryIds.map(
            id => String(id)
        ),

        stops: buildRouteStops(
            deliveries,
            options
        )
    })
}

// ==================== GET LATEST ROUTE VERSION ====================

const getLatestRoute = async (
    companyId, tripId, session = null
) => {

    return TripRoute.findOne({
        companyId,
        tripId
    })
        .sort({ version: -1 })
        .session(session)
        .lean()
}

// ==================== GENERATE TRIP ROUTE ====================

const generateTripRouteService = async (
    companyId, userId, tripId, data
) => {

    const options =
        validateGenerationRequest(data)

    await verifyManagementAccount(
        companyId,
        userId
    )

    const trip = await getCompanyTrip(
        companyId,
        tripId
    )

    verifyTripEligibility(trip)

    const deliveries = await getTripDeliveries(
        companyId,
        trip
    )

    const stops = buildRouteStops(
        deliveries,
        options
    )

    const originalSnapshot =
        createTripSnapshot(
            trip,
            deliveries,
            options
        )

    const latestRoute = await getLatestRoute(
        companyId,
        tripId
    )

    const expectedRouteVersion =
        latestRoute?.version ?? 0

    // External network requests must run
    // outside the MongoDB transaction.

    const result =
        await optimizeMultiStopRouteService(
            stops,
            options.objective
        )

    // ==================== TRANSACTION ====================

    const session = await mongoose.startSession()

    try {

        return await session.withTransaction(
            async () => {

                await verifyManagementAccount(
                    companyId,
                    userId,
                    session
                )

                const currentTrip =
                    await getCompanyTrip(
                        companyId,
                        tripId,
                        session
                    )

                verifyTripEligibility(currentTrip)

                const currentDeliveries =
                    await getTripDeliveries(
                        companyId,
                        currentTrip,
                        session
                    )

                const currentSnapshot =
                    createTripSnapshot(
                        currentTrip,
                        currentDeliveries,
                        options
                    )

                if (
                    currentSnapshot !==
                    originalSnapshot
                ) {
                    throw createError(
                        "Trip changed during route calculation. Retry generation.",
                        409
                    )
                }

                const previousRoute =
                    await getLatestRoute(
                        companyId,
                        tripId,
                        session
                    )

                const currentVersion =
                    previousRoute?.version ?? 0

                if (
                    currentVersion !==
                    expectedRouteVersion
                ) {
                    throw createError(
                        "Another route was generated. Retry generation.",
                        409
                    )
                }

                // Lock the trip document against
                // concurrent lifecycle modifications.

                const tripLock = await Trip.updateOne(
                    {
                        _id: tripId,
                        companyId,
                        status: "assigned",
                        isActive: true,
                        __v: currentTrip.__v
                    },
                    {
                        $inc: { __v: 1 }
                    },
                    {
                        session,
                        timestamps: false
                    }
                )

                if (tripLock.modifiedCount !== 1) {

                    throw createError(
                        "Trip changed during route generation",
                        409
                    )
                }

                // Lock delivery documents to prevent
                // concurrent changes during persistence.

                for (const delivery of currentDeliveries) {

                    const deliveryLock =
                        await Delivery.updateOne(
                            {
                                _id: delivery._id,
                                companyId,
                                status: "assigned",
                                assignedDriver:
                                    currentTrip.driverId,
                                assignedVehicle:
                                    currentTrip.vehicleId
                            },
                            {
                                $inc: { __v: 1 }
                            },
                            {
                                session,
                                timestamps: false
                            }
                        )

                    if (
                        deliveryLock.modifiedCount !== 1
                    ) {
                        throw createError(
                            "Delivery changed during route generation",
                            409
                        )
                    }
                }

                // Archive the previous current route.

                if (previousRoute) {

                    const archived =
                        await TripRoute.updateOne(
                            {
                                _id: previousRoute._id,
                                companyId,
                                tripId,
                                isCurrent: true
                            },
                            {
                                $set: {
                                    isCurrent: false
                                },
                                $inc: { __v: 1 }
                            },
                            { session }
                        )

                    if (archived.modifiedCount !== 1) {

                        throw createError(
                            "Current route changed",
                            409
                        )
                    }
                }

                // Create the new route version.

                const route = new TripRoute({

                    companyId,
                    tripId,

                    driverId: currentTrip.driverId,
                    vehicleId: currentTrip.vehicleId,

                    version: currentVersion + 1,

                    isCurrent: true,

                    generationType: previousRoute
                        ? "manual_recalculation"
                        : "initial",

                    previousRouteId: previousRoute
                        ? previousRoute._id
                        : null,

                    provider: result.provider,
                    profile: result.profile,

                    waypoints: result.waypoints.map(
                        waypoint => ({

                            sequence: waypoint.sequence,

                            waypointType:
                                waypoint.waypointType,

                            deliveryId:
                                waypoint.deliveryId,

                            requestedLocation:
                                waypoint.requestedLocation,

                            snappedLocation:
                                waypoint.snappedLocation,

                            snapDistanceMeters:
                                waypoint.snapDistanceMeters,

                            estimatedServiceSeconds:
                                waypoint.estimatedServiceSeconds,

                            name:
                                waypoint.name.slice(0, 300)
                        })
                    ),

                    legs: result.optimizedRoute.legs.map(
                        leg => ({

                            legNumber: leg.legNumber,

                            fromWaypointIndex:
                                leg.fromWaypointIndex,

                            toWaypointIndex:
                                leg.toWaypointIndex,

                            distanceMeters:
                                leg.distanceMeters,

                            durationSeconds:
                                leg.durationSeconds
                        })
                    ),

                    geometry:
                        result.optimizedRoute.geometry,

                    distanceMeters:
                        result.optimizedRoute.distanceMeters,

                    durationSeconds:
                        result.optimizedRoute.durationSeconds,

                    optimization: {

                        isOptimized:
                            result.isOptimized,

                        algorithm:
                            result.algorithm,

                        originalDistanceMeters:
                            result.originalRoute.distanceMeters,

                        originalDurationSeconds:
                            result.originalRoute.durationSeconds
                    },

                    calculatedAt:
                        result.calculatedAt,

                    createdBy: userId
                })

                await route.save({ session })

                return {

                    route: route.toObject(),

                    objective: result.objective,

                    savings: result.savings,

                    metrics:
                        result.optimizedRoute.metrics,

                    stopEstimates:
                        result.optimizedRoute.stopEstimates
                }
            },
            {
                readConcern: {
                    level: "snapshot"
                },

                writeConcern: {
                    w: "majority"
                },

                readPreference: "primary"
            }
        )
    }
    catch (error) {

        if (error.code === 11000) {

            throw createError(
                "Route version conflict. Retry generation.",
                409
            )
        }

        if (
            error.hasErrorLabel?.(
                "UnknownTransactionCommitResult"
            )
        ) {
            throw createError(
                "Route commit outcome uncertain. Retrieve current route before retrying.",
                503
            )
        }

        throw error
    }
    finally {

        await session.endSession()
    }
}

// ==================== GET CURRENT ROUTE ====================

const getCurrentTripRouteService = async (
    companyId, tripId
) => {

    await getCompanyTrip(
        companyId,
        tripId
    )

    const route = await TripRoute.findOne({
        companyId,
        tripId,
        isCurrent: true
    }).lean()

    return {
        hasRoute: Boolean(route),
        route: route || null
    }
}

// ==================== GET ROUTE HISTORY ====================

const getTripRouteHistoryService = async (
    companyId, tripId, query = {}
) => {

    await getCompanyTrip(
        companyId,
        tripId
    )

    if (
        Object.keys(query).some(
            key => !["page", "limit"].includes(key)
        )
    ) {
        throw createError(
            "Invalid route history query",
            400
        )
    }

    const parsePositiveInteger = (
        value, fallback, max
    ) => {

        if (value === undefined) {
            return fallback
        }

        if (
            typeof value !== "string" ||
            !/^[1-9]\d*$/.test(value)
        ) {
            throw createError(
                "Invalid pagination value",
                400
            )
        }

        const number = Number(value)

        if (
            !Number.isSafeInteger(number) ||
            number > max
        ) {
            throw createError(
                "Invalid pagination value",
                400
            )
        }

        return number
    }

    const page = parsePositiveInteger(
        query.page, 1, 10000
    )

    const limit = parsePositiveInteger(
        query.limit, 10, 50
    )

    const filter = {
        companyId,
        tripId
    }

    const [routes, totalRecords] =
        await Promise.all([

            TripRoute.find(filter)
                .select("-geometry -waypoints -legs -__v")
                .sort({ version: -1 })
                .skip((page - 1) * limit)
                .limit(limit)
                .lean(),

            TripRoute.countDocuments(filter)
        ])

    const totalPages =
        Math.ceil(totalRecords / limit)

    return {

        routes,

        pagination: {

            currentPage: page,
            limit,
            totalRecords,
            totalPages,

            hasNextPage:
                page < totalPages,

            hasPreviousPage:
                page > 1
        }
    }
}

module.exports = {
    generateTripRouteService,
    getCurrentTripRouteService,
    getTripRouteHistoryService
}