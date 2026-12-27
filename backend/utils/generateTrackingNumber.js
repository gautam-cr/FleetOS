
const crypto = require("crypto")

const generateTrackingNumber = () => {

    const date = new Date(
        Date.now() + 330 * 60 * 1000
    )
        .toISOString()
        .slice(0, 10)
        .replace(/-/g, "")

    const randomCode = crypto
        .randomBytes(8)
        .toString("hex")
        .toUpperCase()

    return `FOS-${date}-${randomCode}`
}

module.exports = generateTrackingNumber
