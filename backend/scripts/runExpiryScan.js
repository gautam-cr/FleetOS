require("dotenv").config()

const mongoose = require("mongoose")

const {

    scanCompanyExpiryAlertsService

} = require("../services/expiryAlertServices")


const main = async () => {

    try {

        const companyId = process.argv[2]

        if (!mongoose.isObjectIdOrHexString(companyId)) {

            throw new Error(

                "Usage: node scripts/runExpiryScan.js <companyId>"

            )
        }

        await mongoose.connect(

            process.env.CONNECTION_STRING

        )

        if (mongoose.connection.name !== "FleetOs") {

            throw new Error("Incorrect database")

        }

        const result = await scanCompanyExpiryAlertsService(

            companyId

        )

        console.log("Expiry scan completed")

        console.log(

            JSON.stringify(result, null, 2)

        )

        if (result.errors.length > 0) {

            process.exitCode = 1

        }

    } finally {

        await mongoose.disconnect()

    }
}


main().catch(error => {

    console.error(

        "[FAIL]",

        error.message

    )

    process.exitCode = 1

})