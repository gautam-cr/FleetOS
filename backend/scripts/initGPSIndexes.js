
require("dotenv").config()

const mongoose = require("mongoose")
const connect = require("../config/db")
const GPSLocation = require("../models/gpsLocationModel")

const initializeGPSIndexes = async () => {

    try {

        await connect()

        await GPSLocation.createCollection()

        await GPSLocation.createIndexes()

        const indexes =
            await GPSLocation.collection.indexes()

        const requiredIndexes = [
            "_id_",
            "gps_vehicle_history",
            "gps_trip_history",
            "gps_driver_history",
            "gps_company_geospatial",
            "unique_gps_trip_timestamp"
        ]

        const missingIndexes = requiredIndexes.filter(
            name => !indexes.some(
                index => index.name === name
            )
        )

        if (missingIndexes.length > 0) {
            throw new Error(
                "Missing indexes: " +
                missingIndexes.join(", ")
            )
        }

        const uniqueIndex = indexes.find(
            index =>
                index.name === "unique_gps_trip_timestamp"
        )

        if (
            !uniqueIndex.unique ||
            JSON.stringify(uniqueIndex.key) !==
            JSON.stringify({
                companyId: 1,
                tripId: 1,
                recordedAt: 1
            })
        ) {
            throw new Error(
                "GPS duplicate protection index is invalid"
            )
        }

        console.table(
            indexes.map(index => ({
                name: index.name,
                keys: JSON.stringify(index.key),
                unique: index.unique === true
            }))
        )

        console.log(
            "All six GPS indexes verified successfully"
        )

    } catch (error) {

        console.error(
            "GPS index initialization failed:",
            error.message
        )

        process.exitCode = 1

    } finally {

        await mongoose.disconnect()
    }
}

initializeGPSIndexes()
