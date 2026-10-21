require("dotenv").config()
const mongoose = require("mongoose")
const connectToDB = require("../src/config/db")
const accountModel = require("../src/models/account.model")

async function migrate() {
    try {
        await connectToDB()
        await accountModel.createIndexes()
        await accountModel.assignMissingAccountNumbers()
        console.log("Account number migration completed")
    } catch (error) {
        console.error("Account number migration failed:", error.message)
        process.exitCode = 1
    } finally {
        await mongoose.disconnect()
    }
}

migrate()
