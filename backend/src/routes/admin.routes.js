const { Router } = require("express")
const authMiddleware = require("../middleware/auth.middleware")
const adminController = require("../controllers/admin.controller")

const router = Router()
router.use(authMiddleware.authSystemUserMiddleware)
router.get("/overview", adminController.getOverview)
router.get("/customers", adminController.getCustomers)
router.get("/customers/:customerId", adminController.getCustomer)
router.get("/accounts", adminController.getAccounts)
router.get("/transactions", adminController.getTransactions)

module.exports = router
