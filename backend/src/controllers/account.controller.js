const accountModel = require("../models/account.model");
const transactionModel = require("../models/transactions.model")
const ledgerModel = require("../models/ledger.model")
const mongoose = require("mongoose")
const crypto = require("crypto")
const userModel = require("../models/user.model")
const { toPaise, fromPaise, hasAtMostTwoDecimals } = require("../utils/money")

const MIN_INITIAL_DEPOSIT_INR = 5000
const MIN_INITIAL_DEPOSIT_PAISE = toPaise(MIN_INITIAL_DEPOSIT_INR)

async function verifyCurrentPassword(userId, password) {
    if (typeof password !== "string" || !password) {
        return false
    }
    const user = await userModel.findById(userId).select("+password")
    return Boolean(user && await user.compareMethod(password))
}

async function createAccountController(req, res) {
    if (!await verifyCurrentPassword(req.user._id, req.body?.password)) {
        return res.status(401).json({ message: "Enter your current password to open an account" })
    }

    const rawDeposit = req.body?.initialDeposit
    if (rawDeposit === undefined || rawDeposit === null || rawDeposit === "") {
        return res.status(400).json({
            message: "An initial deposit of at least ₹5,000 is required to open an account"
        })
    }

    const depositPaise = toPaise(rawDeposit)
    if (!Number.isFinite(Number(rawDeposit)) || !hasAtMostTwoDecimals(rawDeposit) || Number.isNaN(depositPaise)) {
        return res.status(400).json({
            message: "Enter a valid initial deposit amount with up to two decimal places"
        })
    }

    if (depositPaise < MIN_INITIAL_DEPOSIT_PAISE) {
        return res.status(400).json({
            message: `Minimum initial deposit of ₹${MIN_INITIAL_DEPOSIT_INR.toLocaleString("en-IN")} is required to open an account`
        })
    }

    const depositAmount = fromPaise(depositPaise)
    const rawIdempotencyKey = req.body?.idempotencyKey
    if (rawIdempotencyKey !== undefined && (typeof rawIdempotencyKey !== "string" || !rawIdempotencyKey.trim() || rawIdempotencyKey.length > 128)) {
        return res.status(400).json({ message: "Invalid idempotency key" })
    }
    const idempotencyKey = rawIdempotencyKey?.trim() || `init-dep-${crypto.randomUUID()}`

    const existingTx = await transactionModel.findOne({ idempotencyKey })
    if (existingTx) {
        const existingAccount = await accountModel.findOne({ _id: existingTx.toAccount, user: req.user._id })
        if (!existingAccount) {
            return res.status(409).json({ message: "This idempotency key has already been used" })
        }
        const balance = await existingAccount.getBalance()
        return res.status(200).json({
            message: "Account already opened with this deposit confirmation",
            account: { ...existingAccount.toObject(), balance },
            transaction: existingTx
        })
    }

    const user = req.user
    let createdAccount
    let createdTransaction

    const session = await mongoose.startSession()
    try {
        await session.withTransaction(async () => {
            for (let attempt = 0; attempt < 3; attempt += 1) {
                try {
                    const accountNumber = await accountModel.generateAccountNumber()
                    createdAccount = (await accountModel.create([{
                        user: user._id,
                        accountNumber,
                        status: "ACTIVE",
                        currency: "INR"
                    }], { session }))[0]
                    break
                } catch (error) {
                    if (error.code !== 11000 || attempt === 2) {
                        throw error
                    }
                }
            }

            createdTransaction = (await transactionModel.create([{
                type: "INITIAL_DEPOSIT",
                fromAccount: null,
                toAccount: createdAccount._id,
                amount: depositAmount,
                status: "COMPLETED",
                isSimulated: true,
                description: "Simulated initial deposit (Demo - not a real payment)",
                idempotencyKey
            }], { session }))[0]

            await ledgerModel.create([{
                account: createdAccount._id,
                amount: depositAmount,
                transaction: createdTransaction._id,
                type: "CREDIT"
            }], { session })
        })
    } catch (error) {
        if (error.code === 11000) {
            const duplicateTx = await transactionModel.findOne({ idempotencyKey })
            if (duplicateTx) {
                const duplicateAccount = await accountModel.findOne({ _id: duplicateTx.toAccount, user: req.user._id })
                if (duplicateAccount) {
                    const balance = await duplicateAccount.getBalance()
                    return res.status(200).json({
                        message: "Account already opened with this deposit confirmation",
                        account: { ...duplicateAccount.toObject(), balance },
                        transaction: duplicateTx
                    })
                }
            }
        }
        throw error
    } finally {
        await session.endSession()
    }

    const accountData = createdAccount.toObject()
    accountData.balance = depositAmount

    return res.status(201).json({
        message: "Account opened and simulated initial deposit credited",
        account: accountData,
        transaction: createdTransaction
    })
}

async function getUserAccountsController(req, res) {
    await accountModel.assignMissingAccountNumbers()
    const accounts = await accountModel.find({ user: req.user._id });
    const accountsWithBalances = await Promise.all(accounts.map(async (account) => {
        const data = account.toObject()
        data.balance = await account.getBalance()
        return data
    }))

    res.status(200).json({
        accounts: accountsWithBalances
    })
}

async function getAccountBalanceController(req, res) {
    const { accountId } = req.params;

    const account = await accountModel.findOne({
        _id: accountId,
        user: req.user._id
    })

    if (!account) {
        return res.status(404).json({
            message: "Account not found"
        })
    }

    const balance = await account.getBalance();

    res.status(200).json({
        accountId: account._id,
        balance: balance
    })
}

async function closeAccountController(req, res) {
    const { accountId } = req.params
    if (!mongoose.isValidObjectId(accountId)) {
        return res.status(400).json({ message: "Invalid account id" })
    }
    if (!await verifyCurrentPassword(req.user._id, req.body?.password)) {
        return res.status(401).json({ message: "Enter your current password to close this account" })
    }

    const session = await mongoose.startSession()
    try {
        await session.withTransaction(async () => {
            const account = await accountModel.findOne({
                _id: accountId,
                user: req.user._id,
                status: "ACTIVE"
            }).select("+transferVersion").session(session)

            if (!account) {
                const ownedAccount = await accountModel.findOne({
                    _id: accountId,
                    user: req.user._id
                }).select("status").session(session)
                const error = new Error(ownedAccount ? "This account is already closed" : "Account not found")
                error.code = ownedAccount ? "ACCOUNT_CLOSED" : "ACCOUNT_NOT_FOUND"
                throw error
            }

            const version = Number.isInteger(account.transferVersion) ? account.transferVersion : 0
            const lockFilter = {
                _id: account._id,
                user: req.user._id,
                status: "ACTIVE",
                ...(Number.isInteger(account.transferVersion)
                    ? { transferVersion: account.transferVersion }
                    : { transferVersion: { $exists: false } })
            }
            const lock = await accountModel.updateOne(
                lockFilter,
                { $inc: { transferVersion: 1 } },
                { session }
            )
            if (lock.matchedCount !== 1) {
                const error = new Error("A transfer is in progress. Please try again shortly.")
                error.code = "TRANSFER_IN_PROGRESS"
                throw error
            }

            const pendingTransaction = await transactionModel.exists({
                status: "PENDING",
                $or: [{ fromAccount: account._id }, { toAccount: account._id }]
            }).session(session)
            if (pendingTransaction) {
                const error = new Error("This account has a pending transaction. Please try again when it is complete.")
                error.code = "PENDING_TRANSACTION"
                throw error
            }

            const balance = await account.getBalance(session)
            if (balance !== 0) {
                const error = new Error("Transfer out the remaining balance before closing this account.")
                error.code = "NONZERO_BALANCE"
                throw error
            }

            const closed = await accountModel.updateOne(
                {
                    _id: account._id,
                    user: req.user._id,
                    status: "ACTIVE",
                    transferVersion: version + 1
                },
                { $set: { status: "CLOSED" }, $inc: { transferVersion: 1 } },
                { session }
            )
            if (closed.matchedCount !== 1) {
                const error = new Error("The account changed while it was being closed. Please try again.")
                error.code = "ACCOUNT_CHANGED"
                throw error
            }
        })
    } catch (error) {
        const responses = {
            ACCOUNT_CLOSED: 409,
            ACCOUNT_NOT_FOUND: 404,
            TRANSFER_IN_PROGRESS: 409,
            PENDING_TRANSACTION: 409,
            NONZERO_BALANCE: 409,
            ACCOUNT_CHANGED: 409
        }
        if (responses[error.code]) {
            return res.status(responses[error.code]).json({ message: error.message })
        }
        throw error
    } finally {
        await session.endSession()
    }

    return res.status(200).json({
        message: "Account closed successfully. Transaction records have been retained.",
        accountId
    })
}


module.exports = {
    createAccountController,
    getUserAccountsController,
    getAccountBalanceController,
    closeAccountController
}