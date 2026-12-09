const mongoose = require("mongoose")
const crypto = require("crypto")
const loanModel = require("../models/loan.model")
const { LOAN_PURPOSES, LOAN_STATUSES } = require("../models/loan.model")
const loanRepaymentModel = require("../models/loanRepayment.model")
const accountModel = require("../models/account.model")
const transactionModel = require("../models/transactions.model")
const ledgerModel = require("../models/ledger.model")
const { toPaise, fromPaise, hasAtMostTwoDecimals } = require("../utils/money")

async function applyForLoan(req, res) {
    const { accountId, requestedAmount, durationMonths, loanPurpose, description } = req.body

    if (!mongoose.isValidObjectId(accountId)) {
        return res.status(400).json({ message: "Please select a valid active bank account for loan disbursement" })
    }

    const amountPaise = toPaise(requestedAmount)
    if (!Number.isFinite(Number(requestedAmount)) || !hasAtMostTwoDecimals(requestedAmount) || amountPaise <= 0) {
        return res.status(400).json({ message: "Enter a valid requested loan amount greater than zero" })
    }
    if (amountPaise > toPaise(100000000)) {
        return res.status(400).json({ message: "Requested loan amount exceeds the maximum allowed limit" })
    }

    const months = Number(durationMonths)
    if (!Number.isInteger(months) || months < 1 || months > 360) {
        return res.status(400).json({ message: "Loan duration must be an integer between 1 and 360 months" })
    }

    if (!LOAN_PURPOSES.includes(loanPurpose)) {
        return res.status(400).json({ message: `Loan purpose must be one of: ${LOAN_PURPOSES.join(", ")}` })
    }

    const cleanDescription = typeof description === "string" ? description.trim() : ""
    if (cleanDescription.length < 5 || cleanDescription.length > 500) {
        return res.status(400).json({ message: "Please provide a description between 5 and 500 characters" })
    }

    const account = await accountModel.findOne({
        _id: accountId,
        user: req.user._id
    })
    if (!account) {
        return res.status(404).json({ message: "Selected bank account was not found" })
    }
    if (account.status !== "ACTIVE") {
        return res.status(400).json({ message: "Only an ACTIVE bank account can receive a loan disbursement" })
    }

    const loanId = await loanModel.generateLoanId()
    const loan = await loanModel.create({
        loanId,
        customerId: req.user._id,
        accountId: account._id,
        requestedAmount: fromPaise(amountPaise),
        durationMonths: months,
        loanPurpose,
        description: cleanDescription,
        status: "PENDING",
        applicationDate: new Date()
    })

    const populated = await loanModel.findById(loan._id)
        .populate("accountId", "accountNumber currency status")

    return res.status(201).json({
        message: "Loan application submitted successfully and is pending admin review",
        loan: populated
    })
}

async function getCustomerLoans(req, res) {
    const filter = { customerId: req.user._id }
    if (req.query.status) {
        if (!LOAN_STATUSES.includes(req.query.status)) {
            return res.status(400).json({ message: "Invalid loan status filter" })
        }
        filter.status = req.query.status
    }

    const loans = await loanModel.find(filter)
        .populate("accountId", "accountNumber currency status")
        .populate("approvedBy", "name email")
        .populate("rejectedBy", "name email")
        .sort({ createdAt: -1 })

    const repayments = await loanRepaymentModel.find({ customerId: req.user._id, status: "COMPLETED" })
        .populate("loanId", "loanId loanPurpose")
        .populate("accountId", "accountNumber")
        .populate("transactionId", "idempotencyKey status createdAt")
        .sort({ repaymentDate: -1 })

    const summary = loans.reduce((acc, loan) => {
        acc.totalLoans += 1
        if (loan.status === "PENDING") acc.pendingCount += 1
        if (loan.status === "ACTIVE") {
            acc.activeCount += 1
            acc.totalOutstanding = fromPaise(toPaise(acc.totalOutstanding) + toPaise(loan.outstandingAmount || 0))
            acc.totalMonthlyEMI = fromPaise(toPaise(acc.totalMonthlyEMI) + toPaise(loan.monthlyEMI || 0))
        }
        if (loan.status === "COMPLETED") acc.completedCount += 1
        if (loan.status === "REJECTED") acc.rejectedCount += 1
        return acc
    }, {
        totalLoans: 0,
        pendingCount: 0,
        activeCount: 0,
        completedCount: 0,
        rejectedCount: 0,
        totalOutstanding: 0,
        totalMonthlyEMI: 0,
        totalRepaid: fromPaise(repayments.reduce((sum, item) => sum + toPaise(item.amount), 0))
    })

    return res.status(200).json({
        loans,
        repayments,
        summary
    })
}

async function getCustomerLoanDetail(req, res) {
    const { loanId } = req.params
    const query = mongoose.isValidObjectId(loanId)
        ? { _id: loanId, customerId: req.user._id }
        : { loanId, customerId: req.user._id }

    const loan = await loanModel.findOne(query)
        .populate("accountId", "accountNumber currency status")
        .populate("approvedBy", "name email")
        .populate("rejectedBy", "name email")
        .populate("disbursementTransactionId", "idempotencyKey amount status createdAt")

    if (!loan) {
        return res.status(404).json({ message: "Loan not found" })
    }

    const repayments = await loanRepaymentModel.find({ loanId: loan._id, customerId: req.user._id })
        .populate("accountId", "accountNumber")
        .populate("transactionId", "idempotencyKey status createdAt")
        .sort({ repaymentDate: -1 })

    return res.status(200).json({ loan, repayments })
}

async function repayLoan(req, res) {
    const { loanId } = req.params
    const { accountId, amount: rawAmount, idempotencyKey: rawKey } = req.body

    const repaymentPaise = toPaise(rawAmount)
    if (!Number.isFinite(Number(rawAmount)) || !hasAtMostTwoDecimals(rawAmount) || repaymentPaise <= 0) {
        return res.status(400).json({ message: "Enter a valid repayment amount greater than zero" })
    }

    if (rawKey !== undefined && (typeof rawKey !== "string" || !rawKey.trim() || rawKey.length > 128)) {
        return res.status(400).json({ message: "Invalid idempotency key" })
    }
    const idempotencyKey = rawKey?.trim() || `loan-repay-${crypto.randomUUID()}`

    const existingRepayment = await loanRepaymentModel.findOne({ idempotencyKey })
    if (existingRepayment) {
        if (!existingRepayment.customerId.equals(req.user._id)) {
            return res.status(409).json({ message: "This idempotency key belongs to another repayment" })
        }
        const existingLoan = await loanModel.findById(existingRepayment.loanId)
            .populate("accountId", "accountNumber currency status")
        return res.status(200).json({
            message: "Repayment already processed",
            repayment: existingRepayment,
            loan: existingLoan
        })
    }

    const loanFilter = mongoose.isValidObjectId(loanId)
        ? { _id: loanId, customerId: req.user._id }
        : { loanId, customerId: req.user._id }

    let updatedLoan
    let createdRepayment
    let createdTransaction
    let updatedBalance

    const session = await mongoose.startSession()
    try {
        await session.withTransaction(async () => {
            const loan = await loanModel.findOne(loanFilter).select("+repaymentVersion").session(session)
            if (!loan) {
                const err = new Error("Loan not found")
                err.code = "LOAN_NOT_FOUND"
                throw err
            }
            if (loan.status !== "ACTIVE") {
                const err = new Error(loan.status === "COMPLETED"
                    ? "This loan has already been fully repaid"
                    : "Only ACTIVE loans can accept repayments")
                err.code = "INVALID_LOAN_STATUS"
                throw err
            }

            const outstandingPaise = toPaise(loan.outstandingAmount)
            if (outstandingPaise <= 0) {
                const err = new Error("This loan has no remaining outstanding balance")
                err.code = "INVALID_LOAN_STATUS"
                throw err
            }
            if (repaymentPaise > outstandingPaise) {
                const err = new Error(`Repayment amount cannot exceed the outstanding balance of ₹${fromPaise(outstandingPaise).toLocaleString("en-IN")}`)
                err.code = "OVERPAYMENT"
                throw err
            }

            const targetAccountId = accountId || loan.accountId
            if (!mongoose.isValidObjectId(targetAccountId)) {
                const err = new Error("Invalid repayment account")
                err.code = "INVALID_ACCOUNT"
                throw err
            }

            const account = await accountModel.findOne({
                _id: targetAccountId,
                user: req.user._id
            }).session(session)

            if (!account) {
                const err = new Error("Selected account not found")
                err.code = "INVALID_ACCOUNT"
                throw err
            }
            if (account.status !== "ACTIVE") {
                const err = new Error("Selected account must be ACTIVE to make a repayment")
                err.code = "INVALID_ACCOUNT"
                throw err
            }

            const lockedAccount = await accountModel.updateOne(
                { _id: account._id, status: "ACTIVE" },
                { $inc: { transferVersion: 1 } },
                { session }
            )
            if (lockedAccount.matchedCount !== 1) {
                const err = new Error("Account is currently unavailable for repayment")
                err.code = "CONFLICT"
                throw err
            }

            const balance = await account.getBalance(session)
            const balancePaise = toPaise(balance)
            if (balancePaise < repaymentPaise) {
                const err = new Error("Insufficient account balance for this loan repayment")
                err.code = "INSUFFICIENT_FUNDS"
                throw err
            }

            const repaymentAmount = fromPaise(repaymentPaise)
            const newOutstandingPaise = outstandingPaise - repaymentPaise
            const newOutstanding = fromPaise(newOutstandingPaise)
            const nextStatus = newOutstandingPaise === 0 ? "COMPLETED" : "ACTIVE"
            const now = new Date()

            const loanVersionFilter = Number.isInteger(loan.repaymentVersion)
                ? { repaymentVersion: loan.repaymentVersion }
                : { repaymentVersion: { $exists: false } }

            updatedLoan = await loanModel.findOneAndUpdate(
                {
                    _id: loan._id,
                    customerId: req.user._id,
                    status: "ACTIVE",
                    outstandingAmount: loan.outstandingAmount,
                    ...loanVersionFilter
                },
                {
                    $set: {
                        outstandingAmount: newOutstanding,
                        status: nextStatus,
                        ...(nextStatus === "COMPLETED" ? { completedDate: now } : {})
                    },
                    $inc: { repaymentVersion: 1 }
                },
                { returnDocument: "after", session }
            )

            if (!updatedLoan) {
                const err = new Error("Loan state changed concurrently. Please try again.")
                err.code = "CONFLICT"
                throw err
            }

            createdTransaction = (await transactionModel.create([{
                type: "LOAN_REPAYMENT",
                fromAccount: account._id,
                toAccount: null,
                loanId: loan._id,
                amount: repaymentAmount,
                status: "COMPLETED",
                isSimulated: true,
                description: `Simulated loan repayment for ${loan.loanId}`,
                idempotencyKey
            }], { session }))[0]

            await ledgerModel.create([{
                account: account._id,
                amount: repaymentAmount,
                transaction: createdTransaction._id,
                type: "DEBIT"
            }], { session })

            const repaymentId = await loanRepaymentModel.generateRepaymentId()
            createdRepayment = (await loanRepaymentModel.create([{
                repaymentId,
                loanId: loan._id,
                customerId: req.user._id,
                accountId: account._id,
                amount: repaymentAmount,
                repaymentDate: now,
                transactionId: createdTransaction._id,
                idempotencyKey,
                status: "COMPLETED",
                remainingOutstanding: newOutstanding
            }], { session }))[0]

            updatedBalance = fromPaise(balancePaise - repaymentPaise)
        })
    } catch (error) {
        if (error.code === 11000) {
            const duplicate = await loanRepaymentModel.findOne({ idempotencyKey })
            if (duplicate && duplicate.customerId.equals(req.user._id)) {
                const existingLoan = await loanModel.findById(duplicate.loanId)
                return res.status(200).json({
                    message: "Repayment already processed",
                    repayment: duplicate,
                    loan: existingLoan
                })
            }
            return res.status(409).json({ message: "Duplicate repayment request detected" })
        }
        const statusMap = {
            LOAN_NOT_FOUND: 404,
            INVALID_LOAN_STATUS: 400,
            OVERPAYMENT: 400,
            INVALID_ACCOUNT: 400,
            INSUFFICIENT_FUNDS: 400,
            CONFLICT: 409
        }
        if (statusMap[error.code]) {
            return res.status(statusMap[error.code]).json({ message: error.message })
        }
        throw error
    } finally {
        await session.endSession()
    }

    const populatedLoan = await loanModel.findById(updatedLoan._id)
        .populate("accountId", "accountNumber currency status")
        .populate("approvedBy", "name email")

    return res.status(201).json({
        message: populatedLoan.status === "COMPLETED"
            ? "Final repayment completed! Your loan is now marked COMPLETED."
            : "Simulated loan repayment processed successfully",
        repayment: createdRepayment,
        loan: populatedLoan,
        transaction: createdTransaction,
        accountBalance: updatedBalance
    })
}

module.exports = {
    applyForLoan,
    getCustomerLoans,
    getCustomerLoanDetail,
    repayLoan
}
