
const crypto = require("crypto")


// ==================== GENERATE TRIP NUMBER ====================

const generateTripNumber = () => {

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


    return `TRP-${date}-${randomCode}`
}


// ==================== EXPORT ====================

module.exports = generateTripNumber
