const { Router } = require("express")
const authMiddleware = require("../middleware/auth.middleware")
const adminController = require("../controllers/admin.controller")
const adminLoanController = require("../controllers/adminLoan.controller")

const router = Router()
router.use(authMiddleware.authSystemUserMiddleware)
router.get("/overview", adminController.getOverview)
router.get("/customers", adminController.getCustomers)
router.get("/customers/:customerId", adminController.getCustomer)
router.get("/accounts", adminController.getAccounts)
router.get("/transactions", adminController.getTransactions)

// Admin Loan Management
router.get("/loans/stats", adminLoanController.getAdminLoanStats)
router.get("/loans/repayments", adminLoanController.getAdminLoanRepayments)
router.get("/loans", adminLoanController.getAdminLoans)
router.get("/loans/:loanId", adminLoanController.getAdminLoanDetail)
router.post("/loans/:loanId/approve", adminLoanController.approveLoan)
router.post("/loans/:loanId/reject", adminLoanController.rejectLoan)

module.exports = router
