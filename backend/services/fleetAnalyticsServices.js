const mongoose = require("mongoose")

const Vehicle = require("../models/vehicleModel")

const Trip = require("../models/tripModel")

const createError = require("../utils/createError")

const {

    validateQueryFields,

    getAnalyticsPeriod,

    roundTwoDecimals,

    calculatePercentage,

    runCompanyAnalyticsSnapshot

} = require("../utils/analyticsReportUtils")


// ==================== CONSTANTS ====================

const VEHICLE_STATUSES = [

    "available",

    "assigned",

    "on_trip",

    "maintenance",

    "unavailable"
]

const HOUR_MS = 60 * 60 * 1000


// ==================== HELPERS ====================

const isValidDate = value =>

    value instanceof Date &&

    Number.isFinite(value.getTime())


const toHours = milliseconds =>

    milliseconds === null

        ? null

        : roundTwoDecimals(

            milliseconds / HOUR_MS
        )


const parsePositiveInteger = (

    value,

    fallback,

    field,

    maximum
) => {

    if (value === undefined) {

        return fallback
    }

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


// ==================== MERGE OVERLAPPING INTERVALS ====================

const mergeIntervalDuration = intervals => {

    if (!intervals.length) return 0

    const sorted = intervals

        .map(interval => [...interval])

        .sort((a, b) => a[0] - b[0])

    let [currentStart, currentEnd] = sorted[0]

    let total = 0

    for (let index = 1; index < sorted.length; index++) {

        const [start, end] = sorted[index]

        if (start <= currentEnd) {

            currentEnd = Math.max(

                currentEnd,

                end
            )

        } else {

            total += currentEnd - currentStart

            currentStart = start

            currentEnd = end
        }
    }

    return total + currentEnd - currentStart
}


// ==================== ACTUAL TRIP END ====================

const getActualTripEnd = (trip, asOf) => {

    if (

        trip.status === "in_progress" &&

        trip.isActive === true

    ) {

        return asOf
    }

    const terminalFields = {

        completed: "completedAt",

        failed: "failedAt",

        cancelled: "cancelledAt"
    }

    const field = terminalFields[trip.status]

    if (!field) return null

    const endAt = trip[field]

    if (

        !isValidDate(endAt) ||

        endAt > asOf

    ) {

        return null
    }

    return endAt
}


// ==================== CAPACITY VALIDATION ====================

const hasValidCapacity = trip => {

    return (

        Number.isFinite(trip.totalWeightKg) &&

        Number.isFinite(trip.vehicleCapacityKg) &&

        trip.totalWeightKg > 0 &&

        trip.vehicleCapacityKg > 0 &&

        trip.totalWeightKg <= trip.vehicleCapacityKg
    )
}


// ==================== VEHICLE PERIOD METRICS ====================

const calculateVehicleMetrics = (

    vehicle,

    trips,

    period,

    asOf
) => {

    const reportStart = period.startAt.getTime()

    const reportEnd = Math.min(

        period.endExclusiveAt.getTime(),

        asOf.getTime()
    )

    const hasRegistrationDate =

        isValidDate(vehicle.createdAt)

    const vehicleStart = hasRegistrationDate

        ? Math.max(

            reportStart,

            vehicle.createdAt.getTime()
        )

        : reportStart

    const calendarExposureMs =

        vehicle.isActive === true &&

        hasRegistrationDate

            ? Math.max(

                0,

                reportEnd - vehicleStart
            )

            : null

    let departures = 0

    let overlappingTrips = 0

    let measuredDepartures = 0

    let totalLoadKg = 0

    let totalCapacityKg = 0

    const intervals = []

    for (const trip of trips) {

        if (!isValidDate(trip.startedAt)) {

            continue
        }

        const hasStartedStatus =

            [

                "in_progress",

                "completed",

                "failed",

                "cancelled"

            ].includes(trip.status)

        if (!hasStartedStatus) {

            continue
        }

        if (

            trip.status === "in_progress" &&

            trip.isActive !== true

        ) {

            continue
        }

        const actualStart = trip.startedAt.getTime()


// ==================== DEPARTURE LOAD ====================

        if (

            actualStart >= vehicleStart &&

            actualStart < reportEnd

        ) {

            departures++

            if (hasValidCapacity(trip)) {

                measuredDepartures++

                totalLoadKg += trip.totalWeightKg

                totalCapacityKg += trip.vehicleCapacityKg
            }
        }


// ==================== TRIP OCCUPANCY ====================

        const actualEnd = getActualTripEnd(

            trip,

            asOf
        )

        if (

            !actualEnd ||

            actualEnd.getTime() < actualStart

        ) {

            continue
        }

        const clippedStart = Math.max(

            actualStart,

            vehicleStart
        )

        const clippedEnd = Math.min(

            actualEnd.getTime(),

            reportEnd
        )

        if (clippedEnd > clippedStart) {

            overlappingTrips++

            intervals.push([

                clippedStart,

                clippedEnd
            ])
        }
    }

    const occupiedMs = mergeIntervalDuration(

        intervals
    )

    return {

        departures,

        overlappingTrips,

        calendarExposureMs,

        occupiedMs,

        measuredDepartures,

        totalLoadKg,

        totalCapacityKg
    }
}


// ==================== CAPACITY METRICS ====================

const formatCapacity = metrics => ({

    measuredDepartures:

        metrics.measuredDepartures,

    unmeasuredDepartures:

        metrics.departures -

        metrics.measuredDepartures,

    totalLoadKg:

        roundTwoDecimals(metrics.totalLoadKg),

    totalCapacityKg:

        roundTwoDecimals(metrics.totalCapacityKg),

    weightedLoadUtilizationPercent:

        calculatePercentage(

            metrics.totalLoadKg,

            metrics.totalCapacityKg
        )
})


// ==================== CURRENT FLEET OVERVIEW ====================

const getCurrentFleetOverview = vehicles => {

    const activeByAvailability = Object.fromEntries(

        [...VEHICLE_STATUSES, "unknown"].map(

            status => [status, 0]
        )
    )

    let activeVehicles = 0

    for (const vehicle of vehicles) {

        if (vehicle.isActive !== true) {

            continue
        }

        activeVehicles++

        const status =

            Object.hasOwn(

                activeByAvailability,

                vehicle.availabilityStatus

            )

                ? vehicle.availabilityStatus

                : "unknown"

        activeByAvailability[status]++
    }

    const operatingNow =

        activeByAvailability.on_trip

    const reservedNow =

        activeByAvailability.assigned +

        activeByAvailability.on_trip

    return {

        totalVehicles: vehicles.length,

        activeVehicles,

        inactiveVehicles:

            vehicles.length - activeVehicles,

        activeByAvailability,

        operatingNow,

        reservedNow,

        operatingRatePercent:

            calculatePercentage(

                operatingNow,

                activeVehicles
            ),

        reservationRatePercent:

            calculatePercentage(

                reservedNow,

                activeVehicles
            )
    }
}


// ==================== FLEET UTILIZATION REPORT ====================

const getFleetUtilizationService = async (

    companyId,

    userId,

    query = {}
) => {

    validateQueryFields(

        query,

        [

            "from",

            "to",

            "vehicleId",

            "vehicleType",

            "page",

            "limit"
        ]
    )

    let vehicleId = null

    if (query.vehicleId !== undefined) {

        if (

            typeof query.vehicleId !== "string" ||

            !mongoose.isObjectIdOrHexString(query.vehicleId)

        ) {

            throw createError(

                "Invalid vehicle ID",

                400
            )
        }

        vehicleId = new mongoose.Types.ObjectId(

            query.vehicleId
        )
    }

    if (query.vehicleType !== undefined) {

        const vehicleTypes =

            Vehicle.schema.path("vehicleType").enumValues

        if (

            typeof query.vehicleType !== "string" ||

            !vehicleTypes.includes(query.vehicleType)

        ) {

            throw createError(

                "Invalid vehicle type",

                400
            )
        }
    }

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

            const vehicleFilter = {

                companyId
            }

            if (vehicleId) {

                const exists = await Vehicle.exists({

                    _id: vehicleId,

                    companyId

                }).session(session)

                if (!exists) {

                    throw createError(

                        "Vehicle not found",

                        404
                    )
                }

                vehicleFilter._id = vehicleId
            }

            if (query.vehicleType !== undefined) {

                vehicleFilter.vehicleType =

                    query.vehicleType
            }


// ==================== SELECT VEHICLES ====================

            const vehicles = await Vehicle.find(

                vehicleFilter

            )

                .select(

                    "registrationNumber vehicleType isActive availabilityStatus loadCapacityKg createdAt"
                )

                .sort({

                    registrationNumber: 1,

                    _id: 1
                })

                .session(session)

                .lean()

            const reportEnd = new Date(

                Math.min(

                    period.endExclusiveAt.getTime(),

                    asOf.getTime()
                )
            )


// ==================== SELECT RELEVANT TRIPS ====================

            let trips = []

            if (vehicles.length > 0) {

                trips = await Trip.find({

                    companyId,

                    vehicleId: {

                        $in: vehicles.map(

                            vehicle => vehicle._id
                        )
                    },

                    startedAt: {

                        $type: "date",

                        $lt: reportEnd
                    },

                    $or: [

                        {

                            startedAt: {

                                $gte: period.startAt
                            }
                        },

                        {

                            status: "in_progress",

                            isActive: true
                        },

                        {

                            completedAt: {

                                $gt: period.startAt
                            }
                        },

                        {

                            failedAt: {

                                $gt: period.startAt
                            }
                        },

                        {

                            cancelledAt: {

                                $gt: period.startAt
                            }
                        }
                    ]

                })

                    .select(

                        "vehicleId status isActive startedAt completedAt failedAt cancelledAt totalWeightKg vehicleCapacityKg"
                    )

                    .session(session)

                    .lean()
            }


// ==================== GROUP TRIPS BY VEHICLE ====================

            const tripsByVehicle = new Map()

            for (const trip of trips) {

                const key = trip.vehicleId.toString()

                if (!tripsByVehicle.has(key)) {

                    tripsByVehicle.set(key, [])
                }

                tripsByVehicle.get(key).push(trip)
            }

            const currentFleet =

                getCurrentFleetOverview(vehicles)

            const totals = {

                departures: 0,

                overlappingTrips: 0,

                occupiedMs: 0,

                measuredDepartures: 0,

                totalLoadKg: 0,

                totalCapacityKg: 0,

                vehiclesWithExposure: 0,

                calendarExposureMs: 0,

                measuredOccupiedMs: 0
            }


// ==================== VEHICLE BREAKDOWN ====================

            const vehicleResults = vehicles.map(vehicle => {

                const vehicleTrips =

                    tripsByVehicle.get(

                        vehicle._id.toString()

                    ) || []

                const metrics = calculateVehicleMetrics(

                    vehicle,

                    vehicleTrips,

                    period,

                    asOf
                )

                totals.departures +=

                    metrics.departures

                totals.overlappingTrips +=

                    metrics.overlappingTrips

                totals.occupiedMs +=

                    metrics.occupiedMs

                totals.measuredDepartures +=

                    metrics.measuredDepartures

                totals.totalLoadKg +=

                    metrics.totalLoadKg

                totals.totalCapacityKg +=

                    metrics.totalCapacityKg

                if (

                    metrics.calendarExposureMs !== null &&

                    metrics.calendarExposureMs > 0

                ) {

                    totals.vehiclesWithExposure++

                    totals.calendarExposureMs +=

                        metrics.calendarExposureMs

                    totals.measuredOccupiedMs +=

                        metrics.occupiedMs
                }

                return {

                    vehicleId: vehicle._id,

                    registrationNumber:

                        vehicle.registrationNumber,

                    vehicleType:

                        vehicle.vehicleType,

                    isActive:

                        vehicle.isActive,

                    availabilityStatus:

                        vehicle.availabilityStatus,

                    currentLoadCapacityKg:

                        vehicle.loadCapacityKg,

                    departures:

                        metrics.departures,

                    overlappingTrips:

                        metrics.overlappingTrips,

                    tripOccupancyHours:

                        toHours(metrics.occupiedMs),

                    calendarExposureHours:

                        toHours(metrics.calendarExposureMs),

                    calendarOccupancyPercent:

                        metrics.calendarExposureMs > 0

                            ? calculatePercentage(

                                metrics.occupiedMs,

                                metrics.calendarExposureMs
                            )

                            : null,

                    capacity:

                        formatCapacity(metrics)
                }
            })


// ==================== RETURN REPORT ====================

            const totalPages = Math.ceil(

                vehicles.length / limit
            )

            return {

                companyId,

                companyName: company.name,

                generatedAt: asOf,

                timezone: "Asia/Kolkata",

                period,

                effectiveEndAt: reportEnd,

                filters: {

                    vehicleId,

                    vehicleType:

                        query.vehicleType || null
                },

                currentFleet,

                periodActivity: {

                    departures:

                        totals.departures,

                    overlappingTrips:

                        totals.overlappingTrips,

                    observedTripOccupancyHours:

                        toHours(totals.occupiedMs),

                    capacity:

                        formatCapacity(totals)
                },

                calendarUtilization: {

                    basis:

                        "currently_active_vehicle_calendar_time",

                    vehiclesWithExposure:

                        totals.vehiclesWithExposure,

                    activeVehiclesWithoutExposure:

                        currentFleet.activeVehicles -

                        totals.vehiclesWithExposure,

                    calendarExposureHours:

                        toHours(totals.calendarExposureMs),

                    tripOccupancyHours:

                        toHours(totals.measuredOccupiedMs),

                    ratePercent:

                        calculatePercentage(

                            totals.measuredOccupiedMs,

                            totals.calendarExposureMs
                        )
                },

                vehicles: vehicleResults.slice(

                    (page - 1) * limit,

                    page * limit
                ),

                pagination: {

                    currentPage: page,

                    limit,

                    totalVehicles: vehicles.length,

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

    getFleetUtilizationService,

    mergeIntervalDuration
}