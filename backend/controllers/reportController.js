const {

    generateAnalyticsReportService,

    createAnalyticsReportCsv

} = require("../services/reportExportServices")


// ==================== GENERATE REPORT ====================

const generateAnalyticsReport = async (req, res) => {

    const result = await generateAnalyticsReportService(

        req.companyId,

        req.user.userId,

        req.params.type,

        req.query
    )

    // Company reports must not be publicly cached.

    res.set(

        "Cache-Control",

        "private, no-store"
    )


// ==================== JSON REPORT ====================

    if (result.format === "json") {

        return res.status(200).json({

            success: true,

            message: "Analytics report generated successfully",

            reportType: result.reportType,

            scope: result.scope,

            totalDetails: result.totalDetails,

            detailRowsIncluded: result.detailRowsIncluded,

            report: result.report
        })
    }


// ==================== CSV DOWNLOAD ====================

    const csv = createAnalyticsReportCsv(result)

    res.set({

        "Content-Type":

            "text/csv; charset=utf-8",

        "Content-Disposition":

            `attachment; filename="${csv.filename}"`,

        "X-Content-Type-Options":

            "nosniff",

        "Access-Control-Expose-Headers":

            "Content-Disposition"
    })

    return res.status(200).send(csv.buffer)
}


// ==================== EXPORTS ====================

module.exports = {

    generateAnalyticsReport
}