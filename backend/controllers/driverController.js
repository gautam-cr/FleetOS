
const {
    createDriverService,
    getAllDriversService,
    getDriverByIdService,
    updateDriverService,
    updateDriverLicenseService,
    getDriverLicenseService,
    updateDriverAvailabilityService,
    getOwnDriverProfileService,
    updateOwnDriverAvailabilityService
} = require("../services/driverServices")


// ==================== CREATE DRIVER ====================

const createDriver = async (req, res) => {

    const driver = await createDriverService(
        req.companyId,
        req.body
    )

    res.status(201).json({
        success: true,
        message: "Driver profile created successfully",
        driver: driver
    })
}


// ==================== GET ALL DRIVERS ====================

const getAllDrivers = async (req, res) => {

    const result = await getAllDriversService(
        req.companyId,
        req.query
    )

    res.status(200).json({
        success: true,
        count: result.drivers.length,
        pagination: result.pagination,
        drivers: result.drivers
    })
}


// ==================== GET DRIVER BY ID ====================

const getDriverById = async (req, res) => {

    const driver = await getDriverByIdService(
        req.companyId,
        req.params.id
    )

    res.status(200).json({
        success: true,
        driver: driver
    })
}


// ==================== UPDATE DRIVER ====================

const updateDriver = async (req, res) => {

    const driver = await updateDriverService(
        req.companyId,
        req.params.id,
        req.body
    )

    res.status(200).json({
        success: true,
        message: "Driver information updated successfully",
        driver: driver
    })
}


// ==================== UPDATE DRIVER LICENSE ====================

const updateDriverLicense = async (req, res) => {

    const result = await updateDriverLicenseService(
        req.companyId,
        req.params.id,
        req.body
    )

    res.status(200).json({
        success: true,
        message: "Driver license updated successfully",
        driver: result.driver,
        licenseStatus: result.licenseStatus
    })
}


// ==================== GET DRIVER LICENSE ====================

const getDriverLicense = async (req, res) => {

    const license = await getDriverLicenseService(
        req.companyId,
        req.params.id
    )

    res.status(200).json({
        success: true,
        license: license
    })
}


// ==================== UPDATE DRIVER AVAILABILITY ====================

const updateDriverAvailability = async (req, res) => {

    const driver = await updateDriverAvailabilityService(
        req.companyId,
        req.params.id,
        req.body
    )

    res.status(200).json({
        success: true,
        message: "Driver availability updated successfully",
        driver: driver
    })
}


// ==================== GET OWN DRIVER PROFILE ====================

const getOwnDriverProfile = async (req, res) => {

    const result = await getOwnDriverProfileService(
        req.companyId,
        req.user.userId
    )

    res.status(200).json({
        success: true,
        driver: result.driver,
        licenseStatus: result.licenseStatus
    })
}


// ==================== UPDATE OWN AVAILABILITY ====================

const updateOwnDriverAvailability = async (req, res) => {

    const driver = await updateOwnDriverAvailabilityService(
        req.companyId,
        req.user.userId,
        req.body
    )

    res.status(200).json({
        success: true,
        message: "Availability updated successfully",
        driver: driver
    })
}


// ==================== EXPORTS ====================

module.exports = {
    createDriver,
    getAllDrivers,
    getDriverById,
    updateDriver,
    updateDriverLicense,
    getDriverLicense,
    updateDriverAvailability,
    getOwnDriverProfile,
    updateOwnDriverAvailability
}
