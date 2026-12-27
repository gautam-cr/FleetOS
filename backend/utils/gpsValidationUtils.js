
const createError = require("./createError")

const allowedFields = [
    "latitude",
    "longitude",
    "speedKmph",
    "heading",
    "accuracyMeters",
    "altitudeMeters",
    "recordedAt"
]

const MAX_LOCATION_AGE_MS = 5 * 60 * 1000
const MAX_FUTURE_OFFSET_MS = 30 * 1000


// ==================== VALIDATE FIELDS ====================

const validateFields = data => {

    if (
        !data ||
        typeof data !== "object" ||
        Array.isArray(data)
    ) {
        throw createError(
            "Invalid GPS request body",
            400
        )
    }

    for (const field of Object.keys(data)) {

        if (!allowedFields.includes(field)) {

            throw createError(
                `Unsupported GPS field: ${field}`,
                400
            )
        }
    }
}


// ==================== VALIDATE NUMBERS ====================

const validateNumber = (
    value,
    field,
    min,
    max,
    optional = false
) => {

    if (
        optional &&
        (value === undefined || value === null)
    ) {
        return null
    }

    if (
        typeof value !== "number" ||
        !Number.isFinite(value)
    ) {
        throw createError(
            `${field} must be a valid number`,
            400
        )
    }

    if (value < min || value > max) {

        throw createError(
            `${field} is outside the allowed range`,
            400
        )
    }

    return value
}


// ==================== VALIDATE TIMESTAMP ====================

const validateRecordedAt = (
    value,
    receivedAt
) => {

    const isoPattern =
        /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.\d{1,3})?(Z|[+-]\d{2}:\d{2})$/

    if (typeof value !== "string") {
        throw createError(
            "recordedAt must be an ISO timestamp",
            400
        )
    }

    const match = value.match(isoPattern)

    if (!match) {
        throw createError(
            "recordedAt must include a valid timezone",
            400
        )
    }

    const year = Number(match[1])
    const month = Number(match[2])
    const day = Number(match[3])
    const hour = Number(match[4])
    const minute = Number(match[5])
    const second = Number(match[6])

    const leapYear =
        year % 4 === 0 &&
        (year % 100 !== 0 || year % 400 === 0)

    const daysInMonth = [
        31, leapYear ? 29 : 28, 31, 30,
        31, 30, 31, 31, 30, 31, 30, 31
    ]

    if (
        month < 1 ||
        month > 12 ||
        day < 1 ||
        day > daysInMonth[month - 1] ||
        hour > 23 ||
        minute > 59 ||
        second > 59
    ) {
        throw createError(
            "recordedAt contains an invalid date or time",
            400
        )
    }

    const recordedAt = new Date(value)

    if (!Number.isFinite(recordedAt.getTime())) {

        throw createError(
            "Invalid recordedAt timestamp",
            400
        )
    }

    const age =
        receivedAt.getTime() -
        recordedAt.getTime()

    if (age > MAX_LOCATION_AGE_MS) {

        throw createError(
            "GPS location is older than 5 minutes",
            400
        )
    }

    if (age < -MAX_FUTURE_OFFSET_MS) {

        throw createError(
            "GPS timestamp is too far in the future",
            400
        )
    }

    return recordedAt
}


// ==================== VALIDATE GPS REQUEST ====================

const validateGPSLocation = (
    data,
    receivedAt = new Date()
) => {

    validateFields(data)

    const latitude = validateNumber(
        data.latitude,
        "latitude",
        -90,
        90
    )

    const longitude = validateNumber(
        data.longitude,
        "longitude",
        -180,
        180
    )

    const speedKmph = validateNumber(
        data.speedKmph,
        "speedKmph",
        0,
        300,
        true
    )

    const heading = validateNumber(
        data.heading,
        "heading",
        0,
        360,
        true
    )

    if (heading === 360) {

        throw createError(
            "heading must be less than 360 degrees",
            400
        )
    }

    const accuracyMeters = validateNumber(
        data.accuracyMeters,
        "accuracyMeters",
        0,
        Infinity,
        true
    )

    const altitudeMeters = validateNumber(
        data.altitudeMeters,
        "altitudeMeters",
        -Infinity,
        Infinity,
        true
    )

    const recordedAt = validateRecordedAt(
        data.recordedAt,
        receivedAt
    )

    return {

        location: {
            type: "Point",
            coordinates: [
                longitude,
                latitude
            ]
        },

        speedKmph,
        heading,
        accuracyMeters,
        altitudeMeters,
        recordedAt,
        receivedAt,
        source: "mobile"
    }
}


module.exports = {
    validateGPSLocation
}
