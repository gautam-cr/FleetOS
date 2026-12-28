const express = require("express")

const router = express.Router()

const validate = require("../middleware/validateToken")

const verifyAccount = require("../middleware/verifyAccount")

const authorizeRoles = require("../middleware/authorizeRoles")

const tenantIsolation = require("../middleware/tenantIsolation")

const {

    getNotifications,

    getUnreadCount,

    markNotificationAsRead,

    markAllNotificationsAsRead

} = require("../controllers/notificationController")


router.use(

    validate,

    verifyAccount,

    authorizeRoles(

        "company_admin",

        "dispatcher",

        "driver",

        "customer"

    ),

    tenantIsolation

)


router.get(

    "/",

    getNotifications

)


router.get(

    "/unread-count",

    getUnreadCount

)


router.patch(

    "/read-all",

    markAllNotificationsAsRead

)


router.patch(

    "/:id/read",

    markNotificationAsRead

)


module.exports = router