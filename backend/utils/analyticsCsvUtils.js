const createError = require("./createError")

const MAX_CSV_ROWS = 20000

const MAX_CSV_BYTES = 10 * 1024 * 1024


// ==================== OBJECT ID CHECK ====================

const isObjectId = value =>

    value &&

    typeof value === "object" &&

    value._bsontype === "ObjectId" &&

    typeof value.toHexString === "function"


// ==================== CSV CELL ENCODING ====================

const encodeCsvCell = value => {

    if (value === null || value === undefined) {

        return ""
    }

    if (typeof value === "number") {

        return Number.isFinite(value)

            ? String(value)

            : ""
    }

    if (typeof value === "boolean") {

        return String(value)
    }

    let text

    if (value instanceof Date) {

        text = Number.isFinite(value.getTime())

            ? value.toISOString()

            : ""

    } else if (isObjectId(value)) {

        text = value.toHexString()

    } else {

        text = String(value)
    }

    // Remove embedded null characters.

    text = text.replace(/\u0000/g, "")

    // Protect spreadsheet applications from formula injection.

    if (

        /^[\t\r\n]/.test(text) ||

        /^[\s\u0000-\u001F\u007F\uFEFF]*[=+\-@＝＋－＠]/u.test(text)

    ) {

        text = "'" + text
    }

    // Escape double quotes and quote the complete string.

    return `"${text.replace(/"/g, '""')}"`
}


// ==================== FLATTEN REPORT METRICS ====================

const flattenCsvRows = (

    rows,

    section,

    recordId,

    recordLabel,

    value,

    prefix = ""
) => {

    const scalar =

        value === null ||

        value === undefined ||

        typeof value !== "object" ||

        value instanceof Date ||

        isObjectId(value)

    if (scalar) {

        if (prefix) {

            rows.push([

                section,

                recordId,

                recordLabel,

                prefix,

                value
            ])
        }

        return
    }

    for (const [key, nestedValue] of Object.entries(value)) {

        const path = prefix

            ? `${prefix}.${key}`

            : key

        flattenCsvRows(

            rows,

            section,

            recordId,

            recordLabel,

            nestedValue,

            path
        )
    }
}


// ==================== BUILD CSV ====================

const buildCsv = rows => {

    if (!Array.isArray(rows)) {

        throw createError(

            "Invalid CSV data",

            500
        )
    }

    if (rows.length > MAX_CSV_ROWS) {

        throw createError(

            "Report exceeds the CSV row limit. Narrow your report filters.",

            400
        )
    }

    const header = [

        "section",

        "record_id",

        "record_label",

        "metric",

        "value"
    ]

    const lines = [

        header.map(encodeCsvCell).join(","),

        ...rows.map(row =>

            row.map(encodeCsvCell).join(",")
        )
    ]

    // UTF-8 BOM improves compatibility with Excel.

    const csv = "\uFEFF" + lines.join("\r\n") + "\r\n"

    const buffer = Buffer.from(csv, "utf8")

    if (buffer.length > MAX_CSV_BYTES) {

        throw createError(

            "Report exceeds the 10 MB export limit",

            400
        )
    }

    return buffer
}


// ==================== EXPORTS ====================

module.exports = {

    encodeCsvCell,

    flattenCsvRows,

    buildCsv
}