const mongoose = require("mongoose")
const loanModel = require("../models/loan.model")
const { LOAN_STATUSES } = require("../models/loan.model")
const loanRepaymentModel = require("../models/loanRepayment.model")
const accountModel = require("../models/account.model")
const userModel = require("../models/user.model")
const transactionModel = require("../models/transactions.model")
const ledgerModel = require("../models/ledger.model")
const { toPaise, fromPaise, hasAtMostTwoDecimals, calculateLoanTerms } = require("../utils/money")

function pageOptions(query) {
    const page = Math.max(1, Number.parseInt(query.page, 10) || 1)
    const limit = Math.min(50, Math.max(1, Number.parseInt(query.limit, 10) || 15))
    return { page, limit }
}

function escapeRegex(value) {
    return String(value).replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
}

function maskAccount(account) {
    if (!account) return null
    const data = account.toObject ? account.toObject() : { ...account }
    if (data.accountNumber) {
        data.accountNumber = `•••• ${data.accountNumber.slice(-4)}`
    }
    return data
}

async function computeLoanStats() {
    const [statusAgg, disbursedAgg, outstandingAgg, repaidAgg] = await Promise.all([
        loanModel.aggregate([
            { $group: { _id: "$status", count: { $sum: 1 } } }
        ]),
        loanModel.aggregate([
            { $match: { status: { $in: ["APPROVED", "ACTIVE", "COMPLETED"] } } },
            { $group: { _id: null, total: { $sum: "$approvedAmount" }, count: { $sum: 1 } } }
        ]),
        loanModel.aggregate([
            { $match: { status: "ACTIVE" } },
            { $group: { _id: null, total: { $sum: "$outstandingAmount" } } }
        ]),
        loanRepaymentModel.aggregate([
            { $match: { status: "COMPLETED" } },
            { $group: { _id: null, total: { $sum: "$amount" }, count: { $sum: 1 } } }
        ])
    ])

    const countsByStatus = {}
    let totalApplications = 0
    for (const row of statusAgg) {
        countsByStatus[row._id] = row.count
        totalApplications += row.count
    }

    return {
        totalApplications,
        pendingApplications: countsByStatus.PENDING || 0,
        approvedLoans: disbursedAgg[0]?.count || 0,
        rejectedLoans: countsByStatus.REJECTED || 0,
        activeLoans: countsByStatus.ACTIVE || 0,
        completedLoans: countsByStatus.COMPLETED || 0,
        totalDisbursedAmount: fromPaise(toPaise(disbursedAgg[0]?.total || 0)),
        totalOutstandingAmount: fromPaise(toPaise(outstandingAgg[0]?.total || 0)),
        totalRepaidAmount: fromPaise(toPaise(repaidAgg[0]?.total || 0)),
        totalRepaymentsCount: repaidAgg[0]?.count || 0
    }
}

async function getAdminLoanStats(req, res) {
    const stats = await computeLoanStats()
    return res.status(200).json({ stats })
}

async function getAdminLoans(req, res) {
    const { page, limit } = pageOptions(req.query)
    const filter = {}

    if (req.query.status) {
        if (!LOAN_STATUSES.includes(req.query.status)) {
            return res.status(400).json({ message: "Invalid loan status filter" })
        }
        filter.status = req.query.status
    }

    if (req.query.search) {
        if (typeof req.query.search !== "string") {
            return res.status(400).json({ message: "Search must be text" })
        }
        const search = new RegExp(escapeRegex(req.query.search.trim()), "i")
        const matchingCustomers = await userModel.find({
            $or: [{ name: search }, { email: search }]
        }).select("_id")
        filter.$or = [
            { loanId: search },
            { loanPurpose: search },
            { customerId: { $in: matchingCustomers.map(c => c._id) } }
        ]
    }

    const [loans, total, stats] = await Promise.all([
        loanModel.find(filter)
            .populate("customerId", "name email createdAt")
            .populate("accountId", "accountNumber status currency")
            .populate("approvedBy", "name email")
            .populate("rejectedBy", "name email")
            .sort({ createdAt: -1 })
            .skip((page - 1) * limit)
            .limit(limit),
        loanModel.countDocuments(filter),
        computeLoanStats()
    ])

    return res.status(200).json({
        loans: loans.map(loan => {
            const data = loan.toObject()
            data.accountId = maskAccount(data.accountId)
            return data
        }),
        stats,
        pagination: { page, limit, total, pages: Math.ceil(total / limit) }
    })
}

async function getAdminLoanDetail(req, res) {
    const { loanId } = req.params
    const query = mongoose.isValidObjectId(loanId) ? { _id: loanId } : { loanId }

    const loan = await loanModel.findOne(query)
        .populate("customerId", "name email createdAt")
        .populate("accountId", "accountNumber status currency")
        .populate("approvedBy", "name email")
        .populate("rejectedBy", "name email")
        .populate("disbursementTransactionId", "idempotencyKey amount status createdAt")

    if (!loan) {
        return res.status(404).json({ message: "Loan application not found" })
    }

    const repayments = await loanRepaymentModel.find({ loanId: loan._id })
        .populate("accountId", "accountNumber")
        .populate("transactionId", "idempotencyKey status createdAt")
        .sort({ repaymentDate: -1 })

    const data = loan.toObject()
    data.accountId = maskAccount(data.accountId)

    return res.status(200).json({
        loan: data,
        repayments: repayments.map(item => {
            const r = item.toObject()
            r.accountId = maskAccount(r.accountId)
            return r
        })
    })
}

async function approveLoan(req, res) {
    const { loanId } = req.params
    const query = mongoose.isValidObjectId(loanId) ? { _id: loanId } : { loanId }

    const rawRate = req.body?.interestRate
    const rawDuration = req.body?.durationMonths
    const rawApprovedAmount = req.body?.approvedAmount

    const interestRate = Number(rawRate)
    if (rawRate === undefined || rawRate === null || rawRate === "" || !Number.isFinite(interestRate) || interestRate < 0 || interestRate > 100) {
        return res.status(400).json({ message: "Enter a valid annual interest rate between 0% and 100%" })
    }

    let approvedLoan
    let disbursementTx

    const session = await mongoose.startSession()
    try {
        await session.withTransaction(async () => {
            const loan = await loanModel.findOne(query).session(session)
            if (!loan) {
                const err = new Error("Loan application not found")
                err.code = "LOAN_NOT_FOUND"
                throw err
            }
            if (loan.status !== "PENDING") {
                const err = new Error(`This loan application has already been ${loan.status.toLowerCase()}`)
                err.code = "ALREADY_PROCESSED"
                throw err
            }

            const durationMonths = rawDuration !== undefined && rawDuration !== null && rawDuration !== ""
                ? Number(rawDuration)
                : loan.durationMonths

            if (!Number.isInteger(durationMonths) || durationMonths < 1 || durationMonths > 360) {
                const err = new Error("Repayment duration must be an integer between 1 and 360 months")
                err.code = "VALIDATION_ERROR"
                throw err
            }

            const approvedAmountInput = rawApprovedAmount !== undefined && rawApprovedAmount !== null && rawApprovedAmount !== ""
                ? rawApprovedAmount
                : loan.requestedAmount
            const approvedPaise = toPaise(approvedAmountInput)
            if (!Number.isFinite(Number(approvedAmountInput)) || !hasAtMostTwoDecimals(approvedAmountInput) || approvedPaise <= 0) {
                const err = new Error("Approved loan amount must be a positive amount with at most two decimal places")
                err.code = "VALIDATION_ERROR"
                throw err
            }
            if (approvedPaise > toPaise(loan.requestedAmount)) {
                const err = new Error("Approved amount cannot exceed the requested loan amount")
                err.code = "VALIDATION_ERROR"
                throw err
            }

            const disbursementKey = `loan-disburse-${loan._id}`
            const existingDisbursement = await transactionModel.findOne({ idempotencyKey: disbursementKey }).session(session)
            if (existingDisbursement) {
                const err = new Error("Loan disbursement has already been processed for this application")
                err.code = "DUPLICATE_DISBURSEMENT"
                throw err
            }

            let targetAccount = await accountModel.findOne({
                _id: loan.accountId,
                user: loan.customerId,
                status: "ACTIVE"
            }).session(session)

            if (!targetAccount) {
                targetAccount = await accountModel.findOne({
                    user: loan.customerId,
                    status: "ACTIVE"
                }).session(session)
            }

            if (!targetAccount) {
                const err = new Error("Customer does not have an active account for loan disbursement")
                err.code = "NO_ACTIVE_ACCOUNT"
                throw err
            }

            const lockedAccount = await accountModel.updateOne(
                { _id: targetAccount._id, status: "ACTIVE" },
                { $inc: { transferVersion: 1 } },
                { session }
            )
            if (lockedAccount.matchedCount !== 1) {
                const err = new Error("Customer account could not be locked for disbursement")
                err.code = "CONFLICT"
                throw err
            }

            const approvedAmount = fromPaise(approvedPaise)
            const terms = calculateLoanTerms(approvedAmount, interestRate, durationMonths)
            const approvalDate = new Date()

            disbursementTx = (await transactionModel.create([{
                type: "LOAN_DISBURSEMENT",
                fromAccount: null,
                toAccount: targetAccount._id,
                loanId: loan._id,
                amount: approvedAmount,
                status: "COMPLETED",
                isSimulated: true,
                description: `Simulated loan disbursement for ${loan.loanId} (${loan.loanPurpose})`,
                idempotencyKey: disbursementKey
            }], { session }))[0]

            await ledgerModel.create([{
                account: targetAccount._id,
                amount: approvedAmount,
                transaction: disbursementTx._id,
                type: "CREDIT"
            }], { session })

            approvedLoan = await loanModel.findOneAndUpdate(
                { _id: loan._id, status: "PENDING" },
                {
                    $set: {
                        accountId: targetAccount._id,
                        approvedAmount,
                        interestRate: terms.annualRate,
                        durationMonths: terms.durationMonths,
                        monthlyEMI: terms.monthlyEMI,
                        totalRepaymentAmount: terms.totalRepaymentAmount,
                        outstandingAmount: terms.totalRepaymentAmount,
                        status: "ACTIVE",
                        approvalDate,
                        approvedBy: req.user._id,
                        disbursementTransactionId: disbursementTx._id
                    }
                },
                { returnDocument: "after", session }
            )

            if (!approvedLoan) {
                const err = new Error("Loan application status changed concurrently")
                err.code = "CONFLICT"
                throw err
            }
        })
    } catch (error) {
        if (error.code === 11000) {
            return res.status(409).json({ message: "Duplicate loan disbursement prevented" })
        }
        const statusMap = {
            LOAN_NOT_FOUND: 404,
            ALREADY_PROCESSED: 409,
            DUPLICATE_DISBURSEMENT: 409,
            VALIDATION_ERROR: 400,
            NO_ACTIVE_ACCOUNT: 400,
            CONFLICT: 409
        }
        if (statusMap[error.code]) {
            return res.status(statusMap[error.code]).json({ message: error.message })
        }
        throw error
    } finally {
        await session.endSession()
    }

    const populated = await loanModel.findById(approvedLoan._id)
        .populate("customerId", "name email")
        .populate("accountId", "accountNumber status currency")
        .populate("approvedBy", "name email")

    const data = populated.toObject()
    data.accountId = maskAccount(data.accountId)

    return res.status(200).json({
        message: `Loan ${populated.loanId} approved and ₹${populated.approvedAmount.toLocaleString("en-IN")} disbursed (simulated)`,
        loan: data,
        transaction: disbursementTx
    })
}

async function rejectLoan(req, res) {
    const { loanId } = req.params
    const query = mongoose.isValidObjectId(loanId) ? { _id: loanId } : { loanId }
    const reason = typeof req.body?.reason === "string" ? req.body.reason.trim() : ""

    if (reason.length > 300) {
        return res.status(400).json({ message: "Rejection reason must be 300 characters or fewer" })
    }

    const existing = await loanModel.findOne(query)
    if (!existing) {
        return res.status(404).json({ message: "Loan application not found" })
    }
    if (existing.status !== "PENDING") {
        return res.status(409).json({ message: `This loan application has already been ${existing.status.toLowerCase()}` })
    }

    const rejected = await loanModel.findOneAndUpdate(
        { _id: existing._id, status: "PENDING" },
        {
            $set: {
                status: "REJECTED",
                rejectedBy: req.user._id,
                rejectionDate: new Date(),
                rejectionReason: reason || "Application did not meet approval criteria"
            }
        },
        { returnDocument: "after" }
    )
        .populate("customerId", "name email")
        .populate("accountId", "accountNumber status currency")
        .populate("rejectedBy", "name email")

    if (!rejected) {
        return res.status(409).json({ message: "Loan application status changed concurrently" })
    }

    const data = rejected.toObject()
    data.accountId = maskAccount(data.accountId)

    return res.status(200).json({
        message: `Loan application ${rejected.loanId} rejected`,
        loan: data
    })
}

async function getAdminLoanRepayments(req, res) {
    const { page, limit } = pageOptions(req.query)
    const filter = {}

    if (req.query.loanId && mongoose.isValidObjectId(req.query.loanId)) {
        filter.loanId = req.query.loanId
    }

    if (req.query.search) {
        if (typeof req.query.search !== "string") {
            return res.status(400).json({ message: "Search must be text" })
        }
        const search = new RegExp(escapeRegex(req.query.search.trim()), "i")
        const [matchingCustomers, matchingLoans] = await Promise.all([
            userModel.find({ $or: [{ name: search }, { email: search }] }).select("_id"),
            loanModel.find({ $or: [{ loanId: search }, { loanPurpose: search }] }).select("_id")
        ])
        filter.$or = [
            { repaymentId: search },
            { customerId: { $in: matchingCustomers.map(c => c._id) } },
            { loanId: { $in: matchingLoans.map(l => l._id) } }
        ]
    }

    const [repayments, total] = await Promise.all([
        loanRepaymentModel.find(filter)
            .populate("customerId", "name email")
            .populate("loanId", "loanId loanPurpose approvedAmount outstandingAmount status monthlyEMI")
            .populate("accountId", "accountNumber")
            .populate("transactionId", "idempotencyKey status createdAt")
            .sort({ repaymentDate: -1 })
            .skip((page - 1) * limit)
            .limit(limit),
        loanRepaymentModel.countDocuments(filter)
    ])

    return res.status(200).json({
        repayments: repayments.map(item => {
            const data = item.toObject()
            data.accountId = maskAccount(data.accountId)
            return data
        }),
        pagination: { page, limit, total, pages: Math.ceil(total / limit) }
    })
}

module.exports = {
    computeLoanStats,
    getAdminLoanStats,
    getAdminLoans,
    getAdminLoanDetail,
    approveLoan,
    rejectLoan,
    getAdminLoanRepayments
}
