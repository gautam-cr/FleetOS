require("dotenv").config()

const mongoose = require("mongoose")
const bcrypt = require("bcrypt")
const User = require("../models/userModel")

const createSuperAdmin = async () => {

    await mongoose.connect(process.env.CONNECTION_STRING)

    const name = process.env.SUPER_ADMIN_NAME
    const email = process.env.SUPER_ADMIN_EMAIL
    const password = process.env.SUPER_ADMIN_PASSWORD
    const phone = process.env.SUPER_ADMIN_PHONE

    if (!name || !email || !password || !phone) {
        throw new Error("Super Admin credentials are missing")
    }

    if (password.length < 12 ||
        Buffer.byteLength(password, "utf8") > 72) {
        throw new Error("Invalid Super Admin password length")
    }

    const existingAdmin = await User.findOne({
        role: "super_admin"
    })

    if (existingAdmin) {
        console.log("Super Admin already exists")
        return
    }

    const existingUser = await User.findOne({
        email: email.trim().toLowerCase()
    })

    if (existingUser) {
        throw new Error("Email already registered")
    }

    const hashedPassword = await bcrypt.hash(password, 12)

    await User.create({
        name: name,
        email: email.trim().toLowerCase(),
        password: hashedPassword,
        phone: phone,
        role: "super_admin",
        isActive: true
    })

    console.log("Super Admin created successfully")
}

createSuperAdmin()
    .catch((error) => {
        console.error(error.message)
        process.exitCode = 1
    })
    .finally(async () => {
        await mongoose.disconnect()
    })