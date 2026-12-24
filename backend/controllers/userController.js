
const {
    createUserService,
    getAllUsersService,
    getUserByIdService,
    updateUserService,
    updateUserRoleService,
    updateUserStatusService
} = require("../services/userServices")


// Create User

const createUser = async (req, res) => {

    const user = await createUserService(
        req.companyId,
        req.body
    )

    res.status(201).json({
        success: true,
        message: "User created successfully",
        user: user
    })
}


// Get All Company Users


const getAllUsers = async (req, res) => {

    const result = await getAllUsersService(
        req.companyId,
        req.query
    )

    res.status(200).json({
        success: true,
        count: result.users.length,
        pagination: result.pagination,
        users: result.users
    })
}


// Get User By ID

const getUserById = async (req, res) => {

    const user = await getUserByIdService(
        req.companyId,
        req.params.id
    )

    res.status(200).json({
        success: true,
        user: user
    })
}


// Update User

const updateUser = async (req, res) => {

    const user = await updateUserService(
        req.companyId,
        req.params.id,
        req.body
    )

    res.status(200).json({
        success: true,
        message: "User updated successfully",
        user: user
    })
}


// Update User Role

const updateUserRole = async (req, res) => {

    const user = await updateUserRoleService(
        req.companyId,
        req.params.id,
        req.body
    )

    res.status(200).json({
        success: true,
        message: "User role updated successfully",
        user: user
    })
}


// Activate User

const activateUser = async (req, res) => {

    const user = await updateUserStatusService(
        req.companyId,
        req.params.id,
        true
    )

    res.status(200).json({
        success: true,
        message: "User activated successfully",
        user: user
    })
}


// Deactivate User

const deactivateUser = async (req, res) => {

    const user = await updateUserStatusService(
        req.companyId,
        req.params.id,
        false
    )

    res.status(200).json({
        success: true,
        message: "User deactivated successfully",
        user: user
    })
}


module.exports = {
    createUser,
    getAllUsers,
    getUserById,
    updateUser,
    updateUserRole,
    activateUser,
    deactivateUser
}
