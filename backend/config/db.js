const mongoose=require("mongoose")
async function connect() {
    try{
        await mongoose.connect(process.env.CONNECTION_STRING)
        console.log(`database conncect at ${process.env.CONNECTION_STRING}`)
    }
    catch(error){
        console.log("database not connected")
        console.log(error.message)

    }
    
}
module.exports=connect