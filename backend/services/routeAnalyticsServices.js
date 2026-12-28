const mongoose = require("mongoose")

const Trip = require("../models/tripModel")
const TripRoute = require("../models/tripRouteModel")
const Driver = require("../models/driverModel")
const Vehicle = require("../models/vehicleModel")

const createError = require("../utils/createError")

const {
    validateQueryFields,
    getAnalyticsPeriod,
    roundTwoDecimals,
    calculatePercentage,
    runCompanyAnalyticsSnapshot
} = require("../utils/analyticsReportUtils")


// ==================== HELPERS ====================

const isDate = value =>

    value instanceof Date &&

    Number.isFinite(value.getTime())


const isNonNegativeNumber = value =>

    Number.isFinite(value) &&

    value >= 0


const sameId = (first, second) =>

    first != null &&

    second != null &&

    first.toString() === second.toString()


const roundNullable = value =>

    value === null || value === undefined

        ? null

        : roundTwoDecimals(value)


const secondsToMinutes = value =>

    value === null

        ? null

        : roundTwoDecimals(value / 60)


const getDateRange = (period, asOf) => ({

    $gte: period.startAt,

    $lt: period.endExclusiveAt,

    $lte: asOf
})


const parsePositiveInteger = (

    value,

    fallback,

    field,

    maximum
) => {

    if (value === undefined) return fallback

    if (

        typeof value !== "string" ||

        !/^[1-9]\d*$/.test(value)

    ) {

        throw createError(`Invalid ${field}`, 400)
    }

    const number = Number(value)

    if (

        !Number.isSafeInteger(number) ||

        number > maximum

    ) {

        throw createError(`Invalid ${field}`, 400)
    }

    return number
}


// ==================== RESOURCE ID VALIDATION ====================

const parseResourceId = (value, field) => {

    if (value === undefined) return null

    if (

        typeof value !== "string" ||

        !mongoose.isObjectIdOrHexString(value)

    ) {

        throw createError(`Invalid ${field}`, 400)
    }

    return new mongoose.Types.ObjectId(value)
}


// ==================== SELECT PRE-DEPARTURE BASELINE ====================

const selectTripBaseline = (trip, routes) => {

    if (!isDate(trip.startedAt)) {

        return null
    }

    let selected = null

    for (const route of routes) {

        if (

            !sameId(route.companyId, trip.companyId) ||

            !sameId(route.tripId, trip._id) ||

            !sameId(route.driverId, trip.driverId) ||

            !sameId(route.vehicleId, trip.vehicleId)

        ) {

            continue
        }

        if (

            !isDate(route.calculatedAt) ||

            !isDate(route.createdAt) ||

            route.calculatedAt > trip.startedAt ||

            route.createdAt > trip.startedAt

        ) {

            continue
        }

        if (

            !Number.isSafeInteger(route.version) ||

            route.version < 1

        ) {

            continue
        }

        if (

            !selected ||

            route.version > selected.version

        ) {

            selected = route
        }
    }

    return selected
}


// ==================== PLANNED SERVICE TIME ====================

const getPlannedServiceSeconds = route => {

    if (

        !route ||

        !Array.isArray(route.waypoints) ||

        route.waypoints.length < 2

    ) {

        return null
    }

    let total = 0

    for (const waypoint of route.waypoints) {

        if (

            !isNonNegativeNumber(
                waypoint.estimatedServiceSeconds
            )

        ) {

            return null
        }

        total += waypoint.estimatedServiceSeconds
    }

    return total
}


// ==================== TRIP MEASUREMENTS ====================

const getTripMeasurements = (trip, baseline) => {

    let actualDistanceKm = null

    let actualElapsedSeconds = null

    if (

        isNonNegativeNumber(trip.startOdometerKm) &&

        isNonNegativeNumber(trip.endOdometerKm) &&

        trip.endOdometerKm >= trip.startOdometerKm

    ) {

        actualDistanceKm =

            trip.endOdometerKm -

            trip.startOdometerKm
    }

    if (

        isDate(trip.startedAt) &&

        isDate(trip.completedAt) &&

        trip.completedAt >= trip.startedAt

    ) {

        actualElapsedSeconds =

            (

                trip.completedAt.getTime() -

                trip.startedAt.getTime()

            ) / 1000
    }

    const plannedDistanceKm =

        baseline &&

        isNonNegativeNumber(baseline.distanceMeters)

            ? baseline.distanceMeters / 1000

            : null

    const plannedDrivingSeconds =

        baseline &&

        isNonNegativeNumber(baseline.durationSeconds)

            ? baseline.durationSeconds

            : null

    const plannedServiceSeconds =

        getPlannedServiceSeconds(baseline)

    const plannedElapsedSeconds =

        plannedDrivingSeconds !== null &&

        plannedServiceSeconds !== null

            ? plannedDrivingSeconds +

                plannedServiceSeconds

            : null

    return {

        actualDistanceKm,

        actualElapsedSeconds,

        plannedDistanceKm,

        plannedDrivingSeconds,

        plannedServiceSeconds,

        plannedElapsedSeconds
    }
}


// ==================== FORMAT TRIP COMPARISON ====================

const formatTripComparison = (

    trip,

    baseline,

    measurements
) => {

    const {

        actualDistanceKm,

        actualElapsedSeconds,

        plannedDistanceKm,

        plannedDrivingSeconds,

        plannedServiceSeconds,

        plannedElapsedSeconds

    } = measurements

    const distanceComparable =

        actualDistanceKm !== null &&

        plannedDistanceKm !== null &&

        plannedDistanceKm > 0

    const elapsedComparable =

        actualElapsedSeconds !== null &&

        plannedElapsedSeconds !== null &&

        plannedElapsedSeconds > 0

    const distanceVariance = distanceComparable

        ? actualDistanceKm - plannedDistanceKm

        : null

    const timeVariance = elapsedComparable

        ? actualElapsedSeconds - plannedElapsedSeconds

        : null

    return {

        tripId: trip._id,

        tripNumber: trip.tripNumber,

        driverId: trip.driverId,

        vehicleId: trip.vehicleId,

        completedAt: trip.completedAt,

        baseline: baseline

            ? {

                routeId: baseline._id,

                version: baseline.version,

                calculatedAt: baseline.calculatedAt,

                savedAt: baseline.createdAt
            }

            : null,

        distance: {

            comparable: distanceComparable,

            actualKm: roundNullable(

                actualDistanceKm
            ),

            plannedKm: roundNullable(

                plannedDistanceKm
            ),

            varianceKm: roundNullable(

                distanceVariance
            ),

            variancePercent: distanceComparable

                ? calculatePercentage(

                    distanceVariance,

                    plannedDistanceKm
                )

                : null
        },

        duration: {

            comparable: elapsedComparable,

            actualMinutes:

                secondsToMinutes(actualElapsedSeconds),

            plannedDrivingMinutes:

                secondsToMinutes(plannedDrivingSeconds),

            plannedServiceMinutes:

                secondsToMinutes(plannedServiceSeconds),

            plannedOperationalMinutes:

                secondsToMinutes(plannedElapsedSeconds),

            varianceMinutes:

                secondsToMinutes(timeVariance),

            variancePercent: elapsedComparable

                ? calculatePercentage(

                    timeVariance,

                    plannedElapsedSeconds
                )

                : null
        }
    }
}


// ==================== ACTUAL TRIP SUMMARY ====================

const summarizeCompletedTrips = records => {

    let baselineCount = 0

    let actualDistanceSamples = 0

    let actualDistanceTotal = 0

    let actualDurationSamples = 0

    let actualDurationTotal = 0

    let distanceSamples = 0

    let pairedActualDistance = 0

    let pairedPlannedDistance = 0

    let abovePlanKm = 0

    let belowPlanKm = 0

    let durationSamples = 0

    let pairedActualSeconds = 0

    let pairedPlannedSeconds = 0

    for (const record of records) {

        const measurements = record.measurements

        if (record.baseline) {

            baselineCount++
        }

        if (measurements.actualDistanceKm !== null) {

            actualDistanceSamples++

            actualDistanceTotal +=

                measurements.actualDistanceKm
        }

        if (measurements.actualElapsedSeconds !== null) {

            actualDurationSamples++

            actualDurationTotal +=

                measurements.actualElapsedSeconds
        }

        if (

            measurements.actualDistanceKm !== null &&

            measurements.plannedDistanceKm !== null &&

            measurements.plannedDistanceKm > 0

        ) {

            distanceSamples++

            pairedActualDistance +=

                measurements.actualDistanceKm

            pairedPlannedDistance +=

                measurements.plannedDistanceKm

            const variance =

                measurements.actualDistanceKm -

                measurements.plannedDistanceKm

            if (variance > 0) {

                abovePlanKm += variance

            } else {

                belowPlanKm += Math.abs(variance)
            }
        }

        if (

            measurements.actualElapsedSeconds !== null &&

            measurements.plannedElapsedSeconds !== null &&

            measurements.plannedElapsedSeconds > 0

        ) {

            durationSamples++

            pairedActualSeconds +=

                measurements.actualElapsedSeconds

            pairedPlannedSeconds +=

                measurements.plannedElapsedSeconds
        }
    }

    const distanceVariance =

        pairedActualDistance -

        pairedPlannedDistance

    const elapsedVariance =

        pairedActualSeconds -

        pairedPlannedSeconds

    return {

        completedTrips: records.length,

        baselineCoverage: {

            withPreDepartureRoute: baselineCount,

            withoutPreDepartureRoute:

                records.length - baselineCount,

            coveragePercent: calculatePercentage(

                baselineCount,

                records.length
            )
        },

        actualDistance: {

            measuredTrips: actualDistanceSamples,

            totalKm: actualDistanceSamples

                ? roundTwoDecimals(actualDistanceTotal)

                : null,

            averageKm: actualDistanceSamples

                ? roundTwoDecimals(

                    actualDistanceTotal /

                    actualDistanceSamples
                )

                : null
        },

        actualDuration: {

            measuredTrips: actualDurationSamples,

            averageMinutes: actualDurationSamples

                ? secondsToMinutes(

                    actualDurationTotal /

                    actualDurationSamples
                )

                : null
        },

        distanceComparison: {

            comparableTrips: distanceSamples,

            excludedTrips:

                records.length - distanceSamples,

            plannedKm: distanceSamples

                ? roundTwoDecimals(pairedPlannedDistance)

                : null,

            actualKm: distanceSamples

                ? roundTwoDecimals(pairedActualDistance)

                : null,

            varianceKm: distanceSamples

                ? roundTwoDecimals(distanceVariance)

                : null,

            abovePlanKm: distanceSamples

                ? roundTwoDecimals(abovePlanKm)

                : null,

            belowPlanKm: distanceSamples

                ? roundTwoDecimals(belowPlanKm)

                : null,

            variancePercent: calculatePercentage(

                distanceVariance,

                pairedPlannedDistance
            )
        },

        durationComparison: {

            comparableTrips: durationSamples,

            excludedTrips:

                records.length - durationSamples,

            plannedOperationalMinutes: durationSamples

                ? secondsToMinutes(pairedPlannedSeconds)

                : null,

            actualElapsedMinutes: durationSamples

                ? secondsToMinutes(pairedActualSeconds)

                : null,

            varianceMinutes: durationSamples

                ? secondsToMinutes(elapsedVariance)

                : null,

            variancePercent: calculatePercentage(

                elapsedVariance,

                pairedPlannedSeconds
            )
        }
    }
}


// ==================== PLANNED ROUTE OPTIMIZATION ====================

const summarizePlanning = routes => {

    const latestByTrip = new Map()

    for (const route of routes) {

        const key = route.tripId.toString()

        const previous = latestByTrip.get(key)

        if (

            !previous ||

            route.version > previous.version

        ) {

            latestByTrip.set(key, route)
        }
    }

    const latestPlans = [

        ...latestByTrip.values()
    ]

    let optimizedLatestPlans = 0

    let distanceSamples = 0

    let originalDistanceMeters = 0

    let optimizedDistanceMeters = 0

    let durationSamples = 0

    let originalDurationSeconds = 0

    let optimizedDurationSeconds = 0

    for (const route of latestPlans) {

        if (route.optimization?.isOptimized !== true) {

            continue
        }

        optimizedLatestPlans++

        const originalDistance =

            route.optimization.originalDistanceMeters

        const originalDuration =

            route.optimization.originalDurationSeconds

        if (

            isNonNegativeNumber(originalDistance) &&

            originalDistance > 0 &&

            isNonNegativeNumber(route.distanceMeters)

        ) {

            distanceSamples++

            originalDistanceMeters += originalDistance

            optimizedDistanceMeters += route.distanceMeters
        }

        if (

            isNonNegativeNumber(originalDuration) &&

            originalDuration > 0 &&

            isNonNegativeNumber(route.durationSeconds)

        ) {

            durationSamples++

            originalDurationSeconds += originalDuration

            optimizedDurationSeconds += route.durationSeconds
        }
    }

    const distanceReduction =

        originalDistanceMeters -

        optimizedDistanceMeters

    const durationReduction =

        originalDurationSeconds -

        optimizedDurationSeconds

    return {

        routeVersionsSaved: routes.length,

        tripsWithSavedPlans: latestPlans.length,

        optimizedLatestPlans,

        optimizationDistance: {

            measuredPlans: distanceSamples,

            originalKm: distanceSamples

                ? roundTwoDecimals(

                    originalDistanceMeters / 1000
                )

                : null,

            optimizedKm: distanceSamples

                ? roundTwoDecimals(

                    optimizedDistanceMeters / 1000
                )

                : null,

            estimatedReductionKm: distanceSamples

                ? roundTwoDecimals(

                    distanceReduction / 1000
                )

                : null,

            reductionPercent: calculatePercentage(

                distanceReduction,

                originalDistanceMeters
            )
        },

        optimizationDrivingTime: {

            measuredPlans: durationSamples,

            originalMinutes: durationSamples

                ? secondsToMinutes(

                    originalDurationSeconds
                )

                : null,

            optimizedMinutes: durationSamples

                ? secondsToMinutes(

                    optimizedDurationSeconds
                )

                : null,

            estimatedReductionMinutes: durationSamples

                ? secondsToMinutes(durationReduction)

                : null,

            reductionPercent: calculatePercentage(

                durationReduction,

                originalDurationSeconds
            )
        }
    }
}


// ==================== REPORT SERVICE ====================

const getRouteEfficiencyService = async (

    companyId,

    userId,

    query = {}
) => {

    validateQueryFields(query, [

        "from",
        "to",
        "tripId",
        "driverId",
        "vehicleId",
        "page",
        "limit"
    ])

    const tripId = parseResourceId(

        query.tripId,

        "tripId"
    )

    const driverId = parseResourceId(

        query.driverId,

        "driverId"
    )

    const vehicleId = parseResourceId(

        query.vehicleId,

        "vehicleId"
    )

    const page = parsePositiveInteger(

        query.page,

        1,

        "page",

        100000
    )

    const limit = parsePositiveInteger(

        query.limit,

        20,

        "limit",

        100
    )

    return await runCompanyAnalyticsSnapshot(

        companyId,

        userId,

        async ({

            companyId,

            company,

            session,

            asOf
        }) => {

            const period = getAnalyticsPeriod(

                query,

                asOf
            )


// ==================== VERIFY FILTER OWNERSHIP ====================

            const resources = [

                {

                    id: tripId,

                    model: Trip,

                    name: "Trip"
                },

                {

                    id: driverId,

                    model: Driver,

                    name: "Driver"
                },

                {

                    id: vehicleId,

                    model: Vehicle,

                    name: "Vehicle"
                }
            ]

            for (const resource of resources) {

                if (!resource.id) continue

                const exists = await resource.model.exists({

                    _id: resource.id,

                    companyId

                }).session(session)

                if (!exists) {

                    throw createError(

                        `${resource.name} not found`,

                        404
                    )
                }
            }

            const resourceFilter = {

                companyId
            }

            if (driverId) {

                resourceFilter.driverId = driverId
            }

            if (vehicleId) {

                resourceFilter.vehicleId = vehicleId
            }

            const dateRange = getDateRange(

                period,

                asOf
            )


// ==================== COMPLETED TRIPS ====================

            const completedFilter = {

                ...resourceFilter,

                status: "completed",

                completedAt: dateRange
            }

            if (tripId) {

                completedFilter._id = tripId
            }

            const completedTrips = await Trip.find(

                completedFilter

            )

                .select(

                    "companyId tripNumber driverId vehicleId startedAt completedAt startOdometerKm endOdometerKm"
                )

                .sort({

                    completedAt: -1,

                    _id: -1
                })

                .session(session)

                .lean()


// ==================== LOAD ROUTE BASELINES ====================

            let baselineRoutes = []

            if (completedTrips.length > 0) {

                baselineRoutes = await TripRoute.find({

                    companyId,

                    tripId: {

                        $in: completedTrips.map(

                            trip => trip._id
                        )
                    }

                })

                    .select(

                        "companyId tripId driverId vehicleId version calculatedAt createdAt distanceMeters durationSeconds waypoints.estimatedServiceSeconds"
                    )

                    .session(session)

                    .lean()
            }

            const routesByTrip = new Map()

            for (const route of baselineRoutes) {

                const key = route.tripId.toString()

                if (!routesByTrip.has(key)) {

                    routesByTrip.set(key, [])
                }

                routesByTrip.get(key).push(route)
            }

            const records = completedTrips.map(trip => {

                const baseline = selectTripBaseline(

                    trip,

                    routesByTrip.get(

                        trip._id.toString()

                    ) || []
                )

                return {

                    trip,

                    baseline,

                    measurements: getTripMeasurements(

                        trip,

                        baseline
                    )
                }
            })


// ==================== PLANS SAVED IN THE PERIOD ====================

            const planFilter = {

                ...resourceFilter,

                createdAt: dateRange
            }

            if (tripId) {

                planFilter.tripId = tripId
            }

            const savedPlans = await TripRoute.find(

                planFilter

            )

                .select(

                    "tripId version distanceMeters durationSeconds optimization"
                )

                .session(session)

                .lean()

            const totalPages = Math.ceil(

                records.length / limit
            )


// ==================== RETURN REPORT ====================

            return {

                companyId,

                companyName: company.name,

                generatedAt: asOf,

                timezone: "Asia/Kolkata",

                period,

                filters: {

                    tripId,

                    driverId,

                    vehicleId
                },

                planning:

                    summarizePlanning(savedPlans),

                completedTripPerformance:

                    summarizeCompletedTrips(records),

                tripComparisons: records

                    .slice(

                        (page - 1) * limit,

                        page * limit
                    )

                    .map(record =>

                        formatTripComparison(

                            record.trip,

                            record.baseline,

                            record.measurements
                        )
                    ),

                pagination: {

                    currentPage: page,

                    limit,

                    totalCompletedTrips: records.length,

                    totalPages,

                    hasNextPage: page < totalPages,

                    hasPreviousPage: page > 1
                }
            }
        }
    )
}


// ==================== EXPORTS ====================

module.exports = {

    getRouteEfficiencyService,

    selectTripBaseline,

    getTripMeasurements,

    summarizePlanning
}