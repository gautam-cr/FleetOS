const createError = require("../utils/createError")

const {

    flattenCsvRows,

    buildCsv

} = require("../utils/analyticsCsvUtils")

const {

    getDashboardOverviewService

} = require("./analyticsServices")

const {

    getDeliveryPerformanceService

} = require("./deliveryAnalyticsServices")

const {

    getTripPerformanceService

} = require("./tripAnalyticsServices")

const {

    getFleetUtilizationService

} = require("./fleetAnalyticsServices")

const {

    getDriverPerformanceService

} = require("./driverAnalyticsServices")

const {

    getRouteEfficiencyService

} = require("./routeAnalyticsServices")

const {

    getHistoricalTrendsService

} = require("./trendAnalyticsServices")


// ==================== EXPORT CONFIGURATION ====================

const MAX_FULL_DETAIL_RECORDS = 100

const REPORT_FORMATS = ["json", "csv"]

const REPORT_SCOPES = ["full", "summary", "page"]


// ==================== REPORT DEFINITIONS ====================

const REPORTS = {

    overview: {

        service: getDashboardOverviewService,

        summarySections: [

            "users",

            "drivers",

            "vehicles",

            "deliveries",

            "trips",

            "alerts"
        ]
    },

    deliveries: {

        service: getDeliveryPerformanceService,

        summarySections: [

            "cohort",

            "activity",

            "performance"
        ]
    },

    trips: {

        service: getTripPerformanceService,

        summarySections: [

            "cohort",

            "departures",

            "activity",

            "performance"
        ]
    },

    fleet: {

        service: getFleetUtilizationService,

        summarySections: [

            "currentFleet",

            "periodActivity",

            "calendarUtilization"
        ],

        detail: {

            key: "vehicles",

            section: "vehicle",

            idField: "vehicleId",

            labelField: "registrationNumber",

            paginationTotal: "totalVehicles",

            fields: [

                "vehicleId",

                "registrationNumber",

                "vehicleType",

                "isActive",

                "availabilityStatus",

                "currentLoadCapacityKg",

                "departures",

                "overlappingTrips",

                "tripOccupancyHours",

                "calendarExposureHours",

                "calendarOccupancyPercent",

                "capacity"
            ]
        }
    },

    drivers: {

        service: getDriverPerformanceService,

        summarySections: [

            "summary"
        ],

        detail: {

            key: "drivers",

            section: "driver",

            idField: "driverId",

            labelField: "name",

            paginationTotal: "totalDrivers",

            fields: [

                "driverId",

                "name",

                "accountStatus",

                "availabilityStatus",

                "trips",

                "deliveries"
            ]
        }
    },

    routes: {

        service: getRouteEfficiencyService,

        summarySections: [

            "planning",

            "completedTripPerformance"
        ],

        detail: {

            key: "tripComparisons",

            section: "trip_comparison",

            idField: "tripId",

            labelField: "tripNumber",

            paginationTotal: "totalCompletedTrips",

            fields: [

                "tripId",

                "tripNumber",

                "driverId",

                "vehicleId",

                "completedAt",

                "baseline",

                "distance",

                "duration"
            ]
        }
    },

    trends: {

        service: getHistoricalTrendsService,

        summarySections: [

            "totals"
        ],

        detail: {

            key: "series",

            section: "trend",

            idField: "bucketStart",

            labelField: "bucketStart",

            fields: [

                "bucketStart",

                "from",

                "to",

                "days",

                "deliveries",

                "trips",

                "alerts",

                "routes"
            ]
        }
    }
}


// ==================== SELECT ALLOWED FIELDS ====================

const selectFields = (source, fields) => {

    const selected = {}

    for (const field of fields) {

        if (Object.hasOwn(source, field)) {

            selected[field] = source[field]
        }
    }

    return selected
}


// ==================== GENERATE REPORT ====================

const generateAnalyticsReportService = async (

    companyId,

    userId,

    reportType,

    query = {}
) => {

    if (!Object.hasOwn(REPORTS, reportType)) {

        throw createError(

            "Report type not found",

            404
        )
    }

    const config = REPORTS[reportType]

    const {

        format = "json",

        scope = "full",

        ...filters

    } = query

    if (!REPORT_FORMATS.includes(format)) {

        throw createError(

            "Report format must be json or csv",

            400
        )
    }

    if (!REPORT_SCOPES.includes(scope)) {

        throw createError(

            "Report scope must be full, summary or page",

            400
        )
    }

    const paginated = Boolean(

        config.detail?.paginationTotal
    )

    if (scope === "page" && !paginated) {

        throw createError(

            "Page exports are not supported for this report",

            400
        )
    }

    if (

        scope !== "page" &&

        (

            filters.page !== undefined ||

            filters.limit !== undefined

        )

    ) {

        throw createError(

            "Use scope=page when specifying page or limit",

            400
        )
    }

    const serviceQuery = {

        ...filters
    }

    if (paginated && scope === "full") {

        serviceQuery.page = "1"

        serviceQuery.limit = String(

            MAX_FULL_DETAIL_RECORDS
        )
    }

    if (paginated && scope === "summary") {

        serviceQuery.page = "1"

        serviceQuery.limit = "1"
    }


// ==================== REUSE ANALYTICS SERVICE ====================

    const originalReport = await config.service(

        companyId,

        userId,

        serviceQuery
    )

    const report = {

        ...originalReport
    }

    let totalDetails = 0

    let detailRowsIncluded = 0

    if (config.detail) {

        const details = report[config.detail.key]

        if (!Array.isArray(details)) {

            throw createError(

                "Invalid analytics report structure",

                500
            )
        }

        totalDetails = paginated

            ? report.pagination?.[

                config.detail.paginationTotal

            ]

            : details.length

        if (

            !Number.isSafeInteger(totalDetails) ||

            totalDetails < 0

        ) {

            throw createError(

                "Invalid report pagination metadata",

                500
            )
        }


// ==================== PREVENT SILENT TRUNCATION ====================

        if (scope === "full" && paginated) {

            if (totalDetails > MAX_FULL_DETAIL_RECORDS) {

                throw createError(

                    "Full report exceeds 100 detail records. Use scope=summary, scope=page or narrow your filters.",

                    400
                )
            }

            if (details.length !== totalDetails) {

                throw createError(

                    "Full report detail count is inconsistent",

                    500
                )
            }
        }

        if (scope === "summary") {

            delete report[config.detail.key]

            detailRowsIncluded = 0

        } else {

            detailRowsIncluded = details.length
        }
    }

    return {

        reportType,

        format,

        scope,

        totalDetails,

        detailRowsIncluded,

        report
    }
}


// ==================== CREATE CSV REPORT ====================

const createAnalyticsReportCsv = result => {

    const config = REPORTS[result.reportType]

    const report = result.report

    const rows = []


// ==================== REPORT METADATA ====================

    const metadata = {

        reportType: result.reportType,

        scope: result.scope,

        companyId: report.companyId,

        companyName: report.companyName,

        generatedAt: report.generatedAt,

        timezone: report.timezone,

        totalDetails: result.totalDetails,

        detailRowsIncluded: result.detailRowsIncluded
    }

    if (report.period) {

        metadata.period = report.period
    }

    if (report.today) {

        metadata.today = report.today
    }

    if (report.filters) {

        metadata.filters = report.filters
    }

    if (report.granularity) {

        metadata.granularity = report.granularity
    }

    if (report.effectiveEndAt) {

        metadata.effectiveEndAt = report.effectiveEndAt
    }

    if (report.dataThroughAt) {

        metadata.dataThroughAt = report.dataThroughAt
    }

    if (report.pagination) {

        metadata.pagination = report.pagination
    }

    flattenCsvRows(

        rows,

        "metadata",

        "",

        "",

        metadata
    )


// ==================== SUMMARY METRICS ====================

    for (const section of config.summarySections) {

        if (!Object.hasOwn(report, section)) {

            throw createError(

                `Missing report section: ${section}`,

                500
            )
        }

        flattenCsvRows(

            rows,

            "summary",

            "",

            "",

            report[section],

            section
        )
    }


// ==================== DETAIL METRICS ====================

    if (

        config.detail &&

        result.scope !== "summary"

    ) {

        const records =

            report[config.detail.key]

        for (const record of records) {

            const recordId =

                record[config.detail.idField] || ""

            const recordLabel =

                record[config.detail.labelField] || ""

            const selected = selectFields(

                record,

                config.detail.fields
            )

            flattenCsvRows(

                rows,

                config.detail.section,

                recordId,

                recordLabel,

                selected
            )
        }
    }

    const buffer = buildCsv(rows)


// ==================== SAFE FILE NAME ====================

    const generatedDate = new Date(

        report.generatedAt

    ).toISOString().slice(0, 10)

    const periodLabel = report.period

        ? `${report.period.from}_${report.period.to}`

        : generatedDate

    const pageLabel = result.scope === "page"

        ? `-page-${report.pagination.currentPage}`

        : ""

    const filename =

        `fleetos-${result.reportType}-${result.scope}-${periodLabel}${pageLabel}.csv`

    return {

        filename,

        buffer,

        rowCount: rows.length
    }
}


// ==================== EXPORTS ====================

module.exports = {

    generateAnalyticsReportService,

    createAnalyticsReportCsv
}