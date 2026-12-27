
const mongoose = require("mongoose")


// ==================== DATABASE CONNECTION ====================

const connect = async () => {

    const connectionString =
        process.env.CONNECTION_STRING


    if (!connectionString) {

        throw new Error(
            "CONNECTION_STRING is missing from environment variables"
        )
    }


    const connection = await mongoose.connect(

        connectionString,

        {
            serverSelectionTimeoutMS: 10000
        }
    )


    console.log(
        "MongoDB connected successfully"
    )


    console.log(
        "Database:",
        connection.connection.name
    )


    return connection
}


// ==================== EXPORT ====================

module.exports = connect
