const mongoose = require("mongoose")
const { randomInt } = require("crypto")

const loanRepaymentSchema = new mongoose.Schema({
    repaymentId: {
        type: String,
        required: true,
        unique: true,
        index: true
    },
    loanId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: "loan",
        required: [true, "Loan is required for repayment"],
        index: true
    },
    customerId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: "user",
        required: [true, "Customer is required for repayment"],
        index: true
    },
    accountId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: "account",
        required: [true, "Source account is required for repayment"]
    },
    amount: {
        type: Number,
        required: [true, "Repayment amount is required"],
        min: [0.01, "Repayment amount must be greater than zero"]
    },
    repaymentDate: {
        type: Date,
        default: Date.now
    },
    transactionId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: "transaction",
        required: [true, "Transaction reference is required"],
        unique: true
    },
    idempotencyKey: {
        type: String,
        required: [true, "Idempotency key is required"],
        unique: true
    },
    status: {
        type: String,
        enum: {
            values: ["COMPLETED", "FAILED", "PENDING"],
            message: "Invalid repayment status"
        },
        default: "COMPLETED"
    },
    remainingOutstanding: {
        type: Number,
        default: 0,
        min: 0
    }
}, {
    timestamps: true
})

loanRepaymentSchema.index({ loanId: 1, repaymentDate: -1 })

loanRepaymentSchema.statics.generateRepaymentId = async function () {
    const year = new Date().getFullYear()
    for (let attempt = 0; attempt < 10; attempt += 1) {
        const suffix = randomInt(100000, 999999)
        const repaymentId = `REP-${year}-${suffix}`
        if (!await this.exists({ repaymentId })) {
            return repaymentId
        }
    }
    throw new Error("Unable to generate a unique repayment ID")
}

const loanRepaymentModel = mongoose.model("loanRepayment", loanRepaymentSchema)

module.exports = loanRepaymentModel
