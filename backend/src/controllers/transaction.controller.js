const transactionModel = require("../models/transactions.model")
const ledgerModel = require("../models/ledger.model")
const accountModel = require("../models/account.model")
const emailService = require("../services/email.services")
const mongoose = require("mongoose")
const { toPaise, fromPaise, hasAtMostTwoDecimals } = require("../utils/money")

/**
 * - Create a new transaction
 * THE 10-STEP TRANSFER FLOW:
     * 1. Validate request
     * 2. Validate idempotency key
     * 3. Check account status
     * 4. Derive sender balance from ledger
     * 5. Create transaction (PENDING)
     * 6. Create DEBIT ledger entry
     * 7. Create CREDIT ledger entry
     * 8. Mark transaction COMPLETED
     * 9. Commit MongoDB session
     * 10. Send email notification
 */

async function createTransaction(req, res) {
    const { fromAccount, toAccount, recipientAccountNumber, idempotencyKey, description } = req.body
    const rawAmount = req.body.amount
    const amountPaise = toPaise(rawAmount)
    const amount = fromPaise(amountPaise)
    if (recipientAccountNumber !== undefined &&
        (typeof recipientAccountNumber !== "string" || recipientAccountNumber.length > 32)) {
        return res.status(400).json({ message: "Recipient account number must be text of at most 32 characters" })
    }
    const recipientNumber = recipientAccountNumber?.trim()
    if (!mongoose.isValidObjectId(fromAccount) ||
        (!recipientNumber && !mongoose.isValidObjectId(toAccount)) ||
        !Number.isFinite(Number(rawAmount)) || !hasAtMostTwoDecimals(rawAmount) || amountPaise <= 0 ||
        typeof idempotencyKey !== "string" || !idempotencyKey.trim() ||
        idempotencyKey.length > 128) {
        return res.status(400).json({
            message: "A source account, recipient account number, positive amount and idempotency key are required"
        })
    }
    if (description !== undefined && (typeof description !== "string" || description.length > 160)) {
        return res.status(400).json({ message: "Description must be 160 characters or fewer" })
    }

    const fromUserAccount = await accountModel.findOne({
        _id: fromAccount,
        user: req.user._id
    })
    const toUserAccount = recipientNumber
        ? await accountModel.findOne({ accountNumber: recipientNumber })
        : await accountModel.findById(toAccount)

    if (!fromUserAccount || !toUserAccount) {
        return res.status(400).json({ message: "Invalid source or recipient account" })
    }
    if (fromUserAccount._id.equals(toUserAccount._id)) {
        return res.status(400).json({ message: "Choose a different recipient account" })
    }

    const existingTransaction = await transactionModel.findOne({ idempotencyKey: idempotencyKey.trim() })
    if (existingTransaction) {
        if (!existingTransaction.fromAccount || !existingTransaction.fromAccount.equals(fromUserAccount._id)) {
            return res.status(409).json({ message: "This idempotency key belongs to another transfer" })
        }
        return res.status(200).json({
            message: existingTransaction.status === "COMPLETED"
                ? "Transaction already processed"
                : "Transaction is already processing",
            transaction: existingTransaction
        })
    }
    if (fromUserAccount.status !== "ACTIVE" || toUserAccount.status !== "ACTIVE") {
        return res.status(400).json({ message: "Both accounts must be active to process a transfer" })
    }
    if (fromUserAccount.currency !== toUserAccount.currency) {
        return res.status(400).json({ message: "Transfers between different currencies are not supported" })
    }

    let transaction
    const session = await mongoose.startSession()
    try {
        await session.withTransaction(async () => {
            const accountsToLock = [fromUserAccount, toUserAccount]
                .sort((first, second) => String(first._id).localeCompare(String(second._id)))
            for (const transferAccount of accountsToLock) {
                const lockedAccount = await accountModel.updateOne(
                    { _id: transferAccount._id, status: "ACTIVE" },
                    { $inc: { transferVersion: 1 } },
                    { session }
                )
                if (lockedAccount.matchedCount !== 1) {
                    throw new Error("A transfer account is no longer active")
                }
            }

            const balance = await fromUserAccount.getBalance(session)
            if (toPaise(balance) < amountPaise) {
                throw new Error("Insufficient funds")
            }
            transaction = (await transactionModel.create([{
                type: "TRANSFER",
                fromAccount: fromUserAccount._id,
                toAccount: toUserAccount._id,
                amount,
                idempotencyKey: idempotencyKey.trim(),
                description: description?.trim() || "",
                status: "PENDING"
            }], { session }))[0]
            await ledgerModel.create([
                { account: fromUserAccount._id, amount, transaction: transaction._id, type: "DEBIT" },
                { account: toUserAccount._id, amount, transaction: transaction._id, type: "CREDIT" }
            ], { session })
            transaction.status = "COMPLETED"
            await transaction.save({ session })
        })
    } catch (error) {
        if (error.code === 11000) {
            const duplicate = await transactionModel.findOne({ idempotencyKey: idempotencyKey.trim() })
            if (duplicate) {
                return res.status(200).json({ message: "Transaction already processed", transaction: duplicate })
            }
        }
        if (error.message === "Insufficient funds") {
            return res.status(400).json({ message: "Insufficient funds for this transfer" })
        }
        if (error.message === "A transfer account is no longer active") {
            return res.status(400).json({ message: error.message })
        }
        throw error
    } finally {
        await session.endSession()
    }

    await emailService.sendTransactionEmail(
        req.user.email,
        req.user.name,
        amount,
        toUserAccount.accountNumber
    )
    return res.status(201).json({
        message: "Transaction completed successfully",
        transaction
    })
}

async function getUserTransactions(req, res) {
    const page = Math.max(1, Number.parseInt(req.query.page, 10) || 1)
    const limit = Math.min(50, Math.max(1, Number.parseInt(req.query.limit, 10) || 10))
    const accounts = await accountModel.find({ user: req.user._id }).select("_id")
    const accountIds = accounts.map(account => account._id)
    const filter = { $or: [{ fromAccount: { $in: accountIds } }, { toAccount: { $in: accountIds } }] }
    if (req.query.status) {
        if (!["COMPLETED", "PENDING", "FAILED", "REVERSED"].includes(req.query.status)) {
            return res.status(400).json({ message: "Invalid transaction status filter" })
        }
        filter.status = req.query.status
    }
    if (req.query.type) {
        const validTypes = ["INITIAL_DEPOSIT", "LOAN_DISBURSEMENT", "LOAN_REPAYMENT", "DEPOSIT", "WITHDRAWAL", "TRANSFER"]
        if (!validTypes.includes(req.query.type)) {
            return res.status(400).json({ message: "Invalid transaction type filter" })
        }
        if (req.query.type === "TRANSFER") {
            filter.$and = [{ $or: [{ type: "TRANSFER" }, { type: { $exists: false } }] }]
        } else {
            filter.type = req.query.type
        }
    }
    if (req.query.search) {
        if (typeof req.query.search !== "string") {
            return res.status(400).json({ message: "Search must be text" })
        }
        filter.idempotencyKey = { $regex: req.query.search.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), $options: "i" }
    }
    const [transactions, total] = await Promise.all([
        transactionModel.find(filter)
            .populate("fromAccount", "accountNumber")
            .populate("toAccount", "accountNumber")
            .populate("loanId", "loanId loanPurpose")
            .sort({ createdAt: -1 })
            .skip((page - 1) * limit)
            .limit(limit),
        transactionModel.countDocuments(filter)
    ])
    res.status(200).json({
        transactions: transactions.map(transaction => {
            const data = transaction.toObject()
            const txType = data.type || "TRANSFER"
            data.type = txType
            if (["INITIAL_DEPOSIT", "DEPOSIT", "LOAN_DISBURSEMENT"].includes(txType)) {
                data.direction = "CREDIT"
            } else if (["LOAN_REPAYMENT", "WITHDRAWAL"].includes(txType)) {
                data.direction = "DEBIT"
            } else {
                data.direction = accountIds.some(id => id.equals(transaction.fromAccount?._id)) ? "DEBIT" : "CREDIT"
            }
            return data
        }),
        pagination: { page, limit, total, pages: Math.ceil(total / limit) }
    })
}

async function createInitialFundsTransaction(req, res) {
    const { toAccount, amount, idempotencyKey } = req.body

    if (!toAccount || !amount || !idempotencyKey) {
        return res.status(400).json({
            message: "toAccount, amount and idempotencyKey are required"
        })
    }

    const toUserAccount = await accountModel.findOne({
        _id: toAccount,
    })

    if (!toUserAccount) {
        return res.status(400).json({
            message: "Invalid toAccount"
        })
    }

    const fromUserAccount = await accountModel.findOne({
        user: req.user._id
    })

    if (!fromUserAccount) {
        return res.status(400).json({
            message: "System user account not found"
        })
    }


    const session = await mongoose.startSession()
    session.startTransaction()

    const transaction = new transactionModel({
        fromAccount: fromUserAccount._id,
        toAccount,
        amount,
        idempotencyKey,
        status: "PENDING"
    })

    const debitLedgerEntry = await ledgerModel.create([ {
        account: fromUserAccount._id,
        amount: amount,
        transaction: transaction._id,
        type: "DEBIT"
    } ], { session })

    const creditLedgerEntry = await ledgerModel.create([ {
        account: toAccount,
        amount: amount,
        transaction: transaction._id,
        type: "CREDIT"
    } ], { session })

    transaction.status = "COMPLETED"
    await transaction.save({ session })

    await session.commitTransaction()
    session.endSession()

    return res.status(201).json({
        message: "Initial funds transaction completed successfully",
        transaction: transaction
    })


}

module.exports = {
    createTransaction,
    createInitialFundsTransaction,
    getUserTransactions
}
