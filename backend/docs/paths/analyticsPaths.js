const {
    OPERATIONS,
    id,
    string,
    bool,
    number,
    integer,
    date,
    dateTime,
    nullableId,
    enumOf,
    object,
    arrayOf,
    schemaRef,
    queryParameter,
    pagination,
    operation
} = require("../fleetHelpers")

const metrics = {
    type: "object",
    additionalProperties: true
}

const nullableNumber = {
    ...number,
    nullable: true
}

const reportTypes = enumOf(
    "overview",
    "deliveries",
    "trips",
    "fleet",
    "drivers",
    "routes",
    "trends"
)

const vehicleTypes = enumOf(
    "two_wheeler",
    "three_wheeler",
    "car",
    "van",
    "pickup",
    "mini_truck",
    "truck",
    "heavy_truck"
)

const priority = enumOf(
    "low",
    "normal",
    "high",
    "urgent"
)

const granularity = enumOf(
    "day",
    "week",
    "month"
)

const accountStatus = enumOf(
    "active",
    "inactive",
    "unlinked"
)

const reportFields = {
    companyId: id,
    companyName: string,
    generatedAt: dateTime,
    timezone: enumOf("Asia/Kolkata"),
    period: schemaRef("AnalyticsPeriod")
}

const schemas = {

    AnalyticsPeriod: object({
        from: date,
        to: date,
        days: {
            type: "integer",
            minimum: 1,
            maximum: 366
        },
        startAt: dateTime,
        endExclusiveAt: dateTime
    }),

    DashboardOverview: object({
        companyId: id,
        companyName: string,
        generatedAt: dateTime,
        timezone: enumOf("Asia/Kolkata"),

        today: object({
            startAt: dateTime,
            endExclusiveAt: dateTime
        }),

        users: metrics,
        drivers: metrics,
        vehicles: metrics,
        deliveries: metrics,
        trips: metrics,
        alerts: metrics
    }),

    DeliveryPerformanceReport: object({

        ...reportFields,

        filters: object({
            priority: {
                ...priority,
                nullable: true,
                enum: [...priority.enum, null]
            }
        }),

        cohort: metrics,
        activity: metrics,
        performance: metrics
    }),

    TripPerformanceReport: object({

        ...reportFields,

        filters: object({
            driverId: nullableId,
            vehicleId: nullableId
        }),

        cohort: metrics,
        departures: metrics,
        activity: metrics,
        performance: metrics
    }),

    VehicleUtilizationDetail: object({

        vehicleId: id,
        registrationNumber: string,
        vehicleType: vehicleTypes,
        isActive: bool,

        availabilityStatus: enumOf(
            "available",
            "assigned",
            "on_trip",
            "maintenance",
            "unavailable"
        ),

        currentLoadCapacityKg: number,
        departures: integer,
        overlappingTrips: integer,
        tripOccupancyHours: nullableNumber,
        calendarExposureHours: nullableNumber,
        calendarOccupancyPercent: nullableNumber,
        capacity: metrics
    }),

    FleetUtilizationReport: object({

        ...reportFields,

        effectiveEndAt: dateTime,

        filters: object({
            vehicleId: nullableId,
            vehicleType: {
                ...vehicleTypes,
                nullable: true,
                enum: [...vehicleTypes.enum, null]
            }
        }),

        currentFleet: metrics,
        periodActivity: metrics,
        calendarUtilization: metrics,

        vehicles: arrayOf(
            schemaRef("VehicleUtilizationDetail")
        ),

        pagination: pagination("totalVehicles")
    }),

    DriverPerformanceDetail: object({
        driverId: id,

        name: {
            type: "string",
            nullable: true
        },

        accountStatus,

        availabilityStatus: string,
        trips: metrics,
        deliveries: metrics
    }),

    DriverPerformanceReport: object({

        ...reportFields,

        filters: object({
            driverId: nullableId,
            accountStatus: {
                ...accountStatus,
                nullable: true,
                enum: [...accountStatus.enum, null]
            }
        }),

        summary: metrics,

        drivers: arrayOf(
            schemaRef("DriverPerformanceDetail")
        ),

        pagination: pagination("totalDrivers")
    }),

    RouteEfficiencyReport: object({

        ...reportFields,

        filters: object({
            tripId: nullableId,
            driverId: nullableId,
            vehicleId: nullableId
        }),

        planning: metrics,
        completedTripPerformance: metrics,

        tripComparisons: arrayOf(
            object({
                tripId: id,
                tripNumber: string,
                driverId: id,
                vehicleId: id,
                completedAt: dateTime,
                baseline: {
                    type: "object",
                    nullable: true,
                    additionalProperties: true
                }
            })
        ),

        pagination: pagination(
            "totalCompletedTrips"
        )
    }),

    HistoricalTrendsReport: object({

        ...reportFields,

        granularity,
        dataThroughAt: dateTime,
        bucketCount: integer,
        totals: metrics,

        series: arrayOf(
            object({
                bucketStart: date,
                from: date,
                to: date,
                days: integer
            })
        )
    }),

    AnalyticsExportResult: object({

        success: bool,
        message: string,
        reportType: reportTypes,

        scope: enumOf(
            "full",
            "summary",
            "page"
        ),

        totalDetails: integer,
        detailRowsIncluded: integer,

        report: metrics
    })
}

const periodParameters = [

    queryParameter(
        "from",
        "Start date in IST. Supply both from and to.",
        date
    ),

    queryParameter(
        "to",
        "End date in IST. Maximum range is 366 days; future dates are rejected.",
        date
    )
]

const pageParameters = [

    queryParameter("page", "Page number", {
        type: "integer",
        minimum: 1,
        maximum: 100000,
        default: 1
    }),

    queryParameter("limit", "Page size", {
        type: "integer",
        minimum: 1,
        maximum: 100,
        default: 20
    })
]

const driverParameter = queryParameter(
    "driverId",
    "Filter by company driver",
    id
)

const vehicleParameter = queryParameter(
    "vehicleId",
    "Filter by company vehicle",
    id
)

const tripParameter = queryParameter(
    "tripId",
    "Filter by company trip",
    id
)

const priorityParameter = queryParameter(
    "priority",
    "Delivery priority",
    priority
)

const vehicleTypeParameter = queryParameter(
    "vehicleType",
    "Vehicle type",
    vehicleTypes
)

const accountParameter = queryParameter(
    "accountStatus",
    "Driver account status",
    accountStatus
)

const granularityParameter = queryParameter(
    "granularity",
    "Historical time bucket",
    {
        ...granularity,
        default: "day"
    }
)

const op = (
    operationId,
    summary,
    schemaName,
    parameters = []
) => operation(

    "Analytics",

    OPERATIONS,

    operationId,

    summary,

    {
        report: schemaRef(schemaName)
    },

    {
        message: true,
        parameters
    }
)

const reportExport = operation(

    "Analytics",

    OPERATIONS,

    "generateAnalyticsReport",

    "Generate or download an analytics report",

    {},

    {
        description:
            "Supports JSON and CSV. Page exports are available only for fleet, drivers and routes. Supply page or limit only with scope=page. Filters must match the selected report type. Full paginated exports support up to 100 detail records.",

        parameters: [

            {
                name: "type",
                in: "path",
                required: true,
                schema: reportTypes
            },

            queryParameter("format", "Export format", {
                ...enumOf("json", "csv"),
                default: "json"
            }),

            queryParameter("scope", "Export scope", {
                ...enumOf("full", "summary", "page"),
                default: "full"
            }),

            ...periodParameters,
            driverParameter,
            vehicleParameter,
            tripParameter,
            priorityParameter,
            vehicleTypeParameter,
            accountParameter,
            granularityParameter,
            ...pageParameters
        ]
    }
)

reportExport.responses[200] = {

    description: "Generated JSON report or CSV download",

    headers: {

        "Cache-Control": {
            schema: {
                type: "string",
                example: "private, no-store"
            }
        },

        "Content-Disposition": {
            description:
                "Attachment filename when CSV is requested",
            schema: {
                type: "string"
            }
        }
    },

    content: {

        "application/json": {
            schema: schemaRef("AnalyticsExportResult")
        },

        "text/csv": {
            schema: {
                type: "string",
                format: "binary"
            }
        }
    }
}

const paths = {

    "/api/analytics/overview": {

        get: operation(
            "Analytics",
            OPERATIONS,
            "getDashboardOverview",
            "Get company dashboard overview",
            {
                overview: schemaRef("DashboardOverview")
            },
            {
                message: true
            }
        )
    },

    "/api/analytics/deliveries": {

        get: op(
            "getDeliveryPerformance",
            "Get delivery performance analytics",
            "DeliveryPerformanceReport",
            [
                ...periodParameters,
                priorityParameter
            ]
        )
    },

    "/api/analytics/trips": {

        get: op(
            "getTripPerformance",
            "Get trip performance analytics",
            "TripPerformanceReport",
            [
                ...periodParameters,
                driverParameter,
                vehicleParameter
            ]
        )
    },

    "/api/analytics/fleet": {

        get: op(
            "getFleetUtilization",
            "Get fleet utilization analytics",
            "FleetUtilizationReport",
            [
                ...periodParameters,
                vehicleParameter,
                vehicleTypeParameter,
                ...pageParameters
            ]
        )
    },

    "/api/analytics/drivers": {

        get: op(
            "getDriverPerformance",
            "Get driver performance analytics",
            "DriverPerformanceReport",
            [
                ...periodParameters,
                driverParameter,
                accountParameter,
                ...pageParameters
            ]
        )
    },

    "/api/analytics/routes": {

        get: op(
            "getRouteEfficiency",
            "Get route efficiency analytics",
            "RouteEfficiencyReport",
            [
                ...periodParameters,
                tripParameter,
                driverParameter,
                vehicleParameter,
                ...pageParameters
            ]
        )
    },

    "/api/analytics/trends": {

        get: op(
            "getHistoricalTrends",
            "Get historical time-series analytics",
            "HistoricalTrendsReport",
            [
                ...periodParameters,
                granularityParameter
            ]
        )
    },

    "/api/analytics/reports/{type}": {

        get: reportExport
    }
}

module.exports = { schemas, paths }