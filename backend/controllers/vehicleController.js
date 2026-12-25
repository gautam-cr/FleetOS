
const {
    createVehicleService,
    getAllVehiclesService,
    getVehicleByIdService,
    updateVehicleService,
    getVehicleDocumentsService,
    updateVehicleDocumentsService,
    updateVehicleAvailabilityService,
    assignDriverService,
    unassignDriverService
} = require("../services/vehicleServices")


// ==================== REGISTER VEHICLE ====================

const createVehicle = async (req, res) => {

    const vehicle = await createVehicleService(
        req.companyId,
        req.body
    )

    res.status(201).json({
        success: true,
        message: "Vehicle registered successfully",
        vehicle: vehicle
    })
}


// ==================== GET ALL COMPANY VEHICLES ====================

const getAllVehicles = async (req, res) => {

    const result = await getAllVehiclesService(
        req.companyId,
        req.query
    )

    res.status(200).json({
        success: true,
        count: result.vehicles.length,
        pagination: result.pagination,
        vehicles: result.vehicles
    })
}


// ==================== GET VEHICLE BY ID ====================

const getVehicleById = async (req, res) => {

    const vehicle = await getVehicleByIdService(
        req.companyId,
        req.params.id
    )

    res.status(200).json({
        success: true,
        vehicle: vehicle
    })
}


// ==================== UPDATE VEHICLE INFORMATION ====================

const updateVehicle = async (req, res) => {

    const vehicle = await updateVehicleService(
        req.companyId,
        req.params.id,
        req.body
    )

    res.status(200).json({
        success: true,
        message: "Vehicle information updated successfully",
        vehicle: vehicle
    })
}


// ==================== GET VEHICLE DOCUMENTS ====================

const getVehicleDocuments = async (req, res) => {

    const documents = await getVehicleDocumentsService(
        req.companyId,
        req.params.id
    )

    res.status(200).json({
        success: true,
        documentSummary: documents
    })
}


// ==================== UPDATE VEHICLE DOCUMENTS ====================

const updateVehicleDocuments = async (req, res) => {

    const result = await updateVehicleDocumentsService(
        req.companyId,
        req.params.id,
        req.body
    )

    res.status(200).json({
        success: true,
        message: "Vehicle documents updated successfully",
        vehicle: result.vehicle,
        documentSummary: result.documentSummary
    })
}


// ==================== UPDATE VEHICLE AVAILABILITY ====================

const updateVehicleAvailability = async (req, res) => {

    const result = await updateVehicleAvailabilityService(
        req.companyId,
        req.params.id,
        req.body
    )

    res.status(200).json({
        success: true,
        message: "Vehicle availability updated successfully",
        vehicle: result.vehicle,
        documentSummary: result.documentSummary
    })
}


// ==================== ASSIGN DRIVER ====================

const assignDriver = async (req, res) => {

    const result = await assignDriverService(
        req.companyId,
        req.params.id,
        req.body
    )

    res.status(200).json({
        success: true,
        message: "Driver assigned successfully",
        vehicle: result.vehicle,
        driver: result.driver
    })
}


// ==================== UNASSIGN DRIVER ====================

const unassignDriver = async (req, res) => {

    const result = await unassignDriverService(
        req.companyId,
        req.params.id,
        req.body
    )

    res.status(200).json({
        success: true,
        message: "Driver unassigned successfully",
        vehicle: result.vehicle,
        previousDriverId: result.previousDriverId
    })
}


// ==================== EXPORTS ====================

module.exports = {
    createVehicle,
    getAllVehicles,
    getVehicleById,
    updateVehicle,
    getVehicleDocuments,
    updateVehicleDocuments,
    updateVehicleAvailability,
    assignDriver,
    unassignDriver
}
