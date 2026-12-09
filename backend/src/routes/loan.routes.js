const { Router } = require("express")
const authMiddleware = require("../middleware/auth.middleware")
const loanController = require("../controllers/loan.controller")

const router = Router()

router.use(authMiddleware.authMiddleware)

router.post("/", loanController.applyForLoan)
router.post("/apply", loanController.applyForLoan)
router.get("/", loanController.getCustomerLoans)
router.get("/:loanId", loanController.getCustomerLoanDetail)
router.post("/:loanId/repay", loanController.repayLoan)

module.exports = router
