const accountModel = require("../models/account.model");
const transactionModel = require("../models/transactions.model")
const mongoose = require("mongoose")
const userModel = require("../models/user.model")

async function verifyCurrentPassword(userId, password) {
    if (typeof password !== "string" || !password) {
        return false
    }
    const user = await userModel.findById(userId).select("+password")
    return Boolean(user && await user.compareMethod(password))
}

async function createAccountController(req, res) {
    if (!await verifyCurrentPassword(req.user._id, req.body.password)) {
        return res.status(401).json({ message: "Enter your current password to open an account" })
    }
    const user = req.user;
    let account
    for (let attempt = 0; attempt < 3; attempt += 1) {
        try {
            account = await accountModel.create({
                user: user._id,
                accountNumber: await accountModel.generateAccountNumber()
            })
            break
        } catch (error) {
            if (error.code !== 11000 || attempt === 2) {
                throw error
            }
        }
    }

    res.status(201).json({
        account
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