const mongoose = require("mongoose")
const userModel = require("../models/user.model")
const accountModel = require("../models/account.model")
const transactionModel = require("../models/transactions.model")
const { computeLoanStats } = require("./adminLoan.controller")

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
    const data = account.toObject ? account.toObject() : account
    if (data.accountNumber) {
        data.accountNumber = `•••• ${data.accountNumber.slice(-4)}`
    }
    return data
}

async function getOverview(req, res) {
    const [customers, accounts, transactions, volume, accountStatuses, monthlyTrends, recent, loanStats] = await Promise.all([
        userModel.countDocuments({ systemUser: { $ne: true } }),
        accountModel.countDocuments(),
        transactionModel.countDocuments(),
        transactionModel.aggregate([
            { $match: { status: "COMPLETED" } },
            { $group: { _id: null, total: { $sum: "$amount" } } }
        ]),
        accountModel.aggregate([
            { $group: { _id: "$status", count: { $sum: 1 } } },
            { $project: { _id: 0, status: "$_id", count: 1 } }
        ]),
        transactionModel.aggregate([
            { $match: { status: "COMPLETED", createdAt: { $gte: new Date(Date.now() - 180 * 24 * 60 * 60 * 1000) } } },
            { $group: { _id: { $dateToString: { format: "%Y-%m", date: "$createdAt" } }, volume: { $sum: "$amount" }, count: { $sum: 1 } } },
            { $sort: { _id: 1 } }
        ]),
        transactionModel.find().sort({ createdAt: -1 }).limit(8)
            .populate("fromAccount", "accountNumber")
            .populate("toAccount", "accountNumber"),
        computeLoanStats()
    ])
    res.status(200).json({
        stats: {
            customers,
            accounts,
            transactions,
            volume: volume[0]?.total || 0,
            accountStatuses
        },
        loanStats,
        monthlyTrends,
        recentTransactions: recent.map(transaction => ({
            ...transaction.toObject(),
            type: transaction.type || "TRANSFER",
            fromAccount: maskAccount(transaction.fromAccount),
            toAccount: maskAccount(transaction.toAccount)
        }))
    })
}

async function getCustomers(req, res) {
    const { page, limit } = pageOptions(req.query)
    const filter = { systemUser: { $ne: true } }
    if (req.query.search) {
        const search = new RegExp(escapeRegex(req.query.search), "i")
        filter.$or = [{ name: search }, { email: search }]
    }
    const [customers, total] = await Promise.all([
        userModel.find(filter).select("name email createdAt").sort({ createdAt: -1 })
            .skip((page - 1) * limit).limit(limit).lean(),
        userModel.countDocuments(filter)
    ])
    const ids = customers.map(customer => customer._id)
    const counts = await accountModel.aggregate([
        { $match: { user: { $in: ids } } },
        { $group: { _id: { user: "$user", status: "$status" }, count: { $sum: 1 } } }
    ])
    const countMap = new Map()
    for (const item of counts) {
        const key = String(item._id.user)
        const entry = countMap.get(key) || { total: 0, statuses: {} }
        entry.total += item.count
        entry.statuses[item._id.status] = item.count
        countMap.set(key, entry)
    }
    res.status(200).json({
        customers: customers.map(customer => ({ ...customer, accounts: countMap.get(String(customer._id)) || { total: 0, statuses: {} } })),
        pagination: { page, limit, total, pages: Math.ceil(total / limit) }
    })
}

async function getCustomer(req, res) {
    if (!mongoose.isValidObjectId(req.params.customerId)) {
        return res.status(400).json({ message: "Invalid customer id" })
    }
    const customer = await userModel.findOne({
        _id: req.params.customerId,
        systemUser: { $ne: true }
    }).select("name email createdAt")
    if (!customer) {
        return res.status(404).json({ message: "Customer not found" })
    }
    const accounts = await accountModel.find({ user: customer._id }).sort({ createdAt: -1 })
    const accountDetails = await Promise.all(accounts.map(async account => ({
        ...account.toObject(),
        accountNumber: `•••• ${account.accountNumber?.slice(-4) || "—"}`,
        balance: await account.getBalance()
    })))
    res.status(200).json({ customer, accounts: accountDetails })
}

async function getAccounts(req, res) {
    const { page, limit } = pageOptions(req.query)
    const filter = {}
    if (req.query.status) {
        if (typeof req.query.status !== "string" || !["ACTIVE", "FROZEN", "CLOSED"].includes(req.query.status)) {
            return res.status(400).json({ message: "Invalid account status filter" })
        }
        filter.status = req.query.status
    }
    if (req.query.search) {
        const search = new RegExp(escapeRegex(req.query.search), "i")
        const matchingUsers = await userModel.find({ $or: [{ name: search }, { email: search }] }).select("_id")
        filter.$or = [{ accountNumber: search }, { user: { $in: matchingUsers.map(user => user._id) } }]
    }
    const [accounts, total] = await Promise.all([
        accountModel.find(filter).populate("user", "name email").sort({ createdAt: -1 })
            .skip((page - 1) * limit).limit(limit),
        accountModel.countDocuments(filter)
    ])
    res.status(200).json({
        accounts: await Promise.all(accounts.map(async account => ({
            ...account.toObject(),
            accountNumber: `•••• ${account.accountNumber?.slice(-4) || "—"}`,
            balance: await account.getBalance()
        }))),
        pagination: { page, limit, total, pages: Math.ceil(total / limit) }
    })
}

async function getTransactions(req, res) {
    const { page, limit } = pageOptions(req.query)
    const filter = {}
    if (req.query.status) {
        if (typeof req.query.status !== "string" || !["COMPLETED", "PENDING", "FAILED", "REVERSED"].includes(req.query.status)) {
            return res.status(400).json({ message: "Invalid transaction status filter" })
        }
        filter.status = req.query.status
    }
    if (req.query.type) {
        const validTypes = ["INITIAL_DEPOSIT", "LOAN_DISBURSEMENT", "LOAN_REPAYMENT", "DEPOSIT", "WITHDRAWAL", "TRANSFER"]
        if (typeof req.query.type !== "string" || !validTypes.includes(req.query.type)) {
            return res.status(400).json({ message: "Invalid transaction type filter" })
        }
        if (req.query.type === "TRANSFER") {
            filter.$or = [{ type: "TRANSFER" }, { type: { $exists: false } }]
        } else {
            filter.type = req.query.type
        }
    }
    if (req.query.search) {
        if (typeof req.query.search !== "string") {
            return res.status(400).json({ message: "Search must be text" })
        }
        filter.idempotencyKey = new RegExp(escapeRegex(req.query.search), "i")
    }
    if (req.query.startDate || req.query.endDate) {
        filter.createdAt = {}
        const startDate = req.query.startDate ? new Date(req.query.startDate) : null
        const endDate = req.query.endDate ? new Date(req.query.endDate) : null
        if ((startDate && Number.isNaN(startDate.getTime())) || (endDate && Number.isNaN(endDate.getTime()))) {
            return res.status(400).json({ message: "Invalid transaction date filter" })
        }
        if (startDate && endDate && startDate > endDate) {
            return res.status(400).json({ message: "Start date must be before the end date" })
        }
        if (startDate) filter.createdAt.$gte = startDate
        if (endDate) filter.createdAt.$lte = endDate
    }
    const [transactions, total] = await Promise.all([
        transactionModel.find(filter).sort({ createdAt: -1 })
            .populate({ path: "fromAccount", select: "accountNumber user", populate: { path: "user", select: "name email" } })
            .populate({ path: "toAccount", select: "accountNumber user", populate: { path: "user", select: "name email" } })
            .skip((page - 1) * limit).limit(limit),
        transactionModel.countDocuments(filter)
    ])
    res.status(200).json({
        transactions: transactions.map(transaction => {
            const data = transaction.toObject()
            data.type = data.type || "TRANSFER"
            data.fromAccount = maskAccount(data.fromAccount)
            data.toAccount = maskAccount(data.toAccount)
            return data
        }),
        pagination: { page, limit, total, pages: Math.ceil(total / limit) }
    })
}

module.exports = { getOverview, getCustomers, getCustomer, getAccounts, getTransactions }
