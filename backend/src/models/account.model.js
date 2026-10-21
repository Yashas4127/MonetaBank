const mongoose = require("mongoose")
const ledgerModel = require("./ledger.model")
const { randomInt } = require("crypto")

const accountSchema = new mongoose.Schema({
    accountNumber: {
        type: String,
        unique: true,
        sparse: true
    },
    transferVersion: {
        type: Number,
        default: 0,
        select: false
    },
    user: {
        type: mongoose.Schema.Types.ObjectId,
        ref: "user",
        required: [ true, "Account must be associated with a user" ],
        index: true
    },
    status: {
        type: String,
        enum: {
            values: [ "ACTIVE", "FROZEN", "CLOSED" ],
            message: "Status can be either ACTIVE, FROZEN or CLOSED",
        },
        default: "ACTIVE"
    },
    currency: {
        type: String,
        required: [ true, "Currency is required for creating an account" ],
        default: "INR"
    }
}, {
    timestamps: true
})

accountSchema.index({ user: 1, status: 1 })

accountSchema.statics.generateAccountNumber = async function () {
    for (let attempt = 0; attempt < 10; attempt += 1) {
        const accountNumber = `24${randomInt(0, 1000000000000).toString().padStart(12, "0")}`
        if (!await this.exists({ accountNumber })) {
            return accountNumber
        }
    }
    throw new Error("Unable to generate a unique account number")
}

accountSchema.statics.assignMissingAccountNumbers = async function () {
    let account = await this.findOne({ accountNumber: { $exists: false } }).select("_id")
    while (account) {
        const accountNumber = await this.generateAccountNumber()
        try {
            await this.updateOne(
                { _id: account._id, accountNumber: { $exists: false } },
                { $set: { accountNumber } }
            )
        } catch (error) {
            if (error.code !== 11000) {
                throw error
            }
        }
        account = await this.findOne({ accountNumber: { $exists: false } }).select("_id")
    }
}

accountSchema.methods.getBalance = async function (session) {

    let balanceQuery = ledgerModel.aggregate([
        { $match: { account: this._id } },
        {
            $group: {
                _id: null,
                totalDebit: {
                    $sum: {
                        $cond: [
                            { $eq: [ "$type", "DEBIT" ] },
                            "$amount",
                            0
                        ]
                    }
                },
                totalCredit: {
                    $sum: {
                        $cond: [
                            { $eq: [ "$type", "CREDIT" ] },
                            "$amount",
                            0
                        ]
                    }
                }
            }
        },
        {
            $project: {
                _id: 0,
                balance: { $subtract: [ "$totalCredit", "$totalDebit" ] }
            }
        }
    ])
    if (session) {
        balanceQuery = balanceQuery.session(session)
    }
    const balanceData = await balanceQuery

    if (balanceData.length === 0) {
        return 0
    }

    return balanceData[ 0 ].balance

}


const accountModel = mongoose.model("account", accountSchema)



module.exports = accountModel