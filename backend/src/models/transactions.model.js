const mongoose = require("mongoose")


const transactionSchema = new mongoose.Schema({
    type: {
        type: String,
        enum: {
            values: [
                "INITIAL_DEPOSIT",
                "LOAN_DISBURSEMENT",
                "LOAN_REPAYMENT",
                "DEPOSIT",
                "WITHDRAWAL",
                "TRANSFER"
            ],
            message: "Invalid transaction type"
        },
        default: "TRANSFER",
        index: true
    },
    fromAccount: {
        type: mongoose.Schema.Types.ObjectId,
        ref: "account",
        default: null,
        index: true
    },
    toAccount: {
        type: mongoose.Schema.Types.ObjectId,
        ref: "account",
        default: null,
        index: true
    },
    loanId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: "loan",
        default: null,
        index: true
    },
    isSimulated: {
        type: Boolean,
        default: false
    },
    status: {
        type: String,
        enum: {
            values: [ "PENDING", "COMPLETED", "FAILED", "REVERSED" ],
            message: "Status can be either PENDING, COMPLETED, FAILED or REVERSED",
        },
        default: "PENDING"
    },
    amount: {
        type: Number,
        required: [ true, "Amount is required for creating a transaction" ],
        min: [ 0, "Transaction amount cannot be negative" ]
    },
    description: {
        type: String,
        trim: true,
        maxlength: 160,
        default: ""
    },
    idempotencyKey: {
        type: String,
        required: [ true, "Idempotency Key is required for creating a transaction" ],
        index: true,
        unique: true
    }
}, {
    timestamps: true
})

transactionSchema.pre("validate", function () {
    const type = this.type || "TRANSFER"
    if (type === "TRANSFER") {
        if (!this.fromAccount) {
            this.invalidate("fromAccount", "Transaction must be associated with a from account")
        }
        if (!this.toAccount) {
            this.invalidate("toAccount", "Transaction must be associated with a to account")
        }
    } else if (["INITIAL_DEPOSIT", "DEPOSIT", "LOAN_DISBURSEMENT"].includes(type)) {
        if (!this.toAccount) {
            this.invalidate("toAccount", "Credit transaction must be associated with a destination account")
        }
    } else if (["LOAN_REPAYMENT", "WITHDRAWAL"].includes(type)) {
        if (!this.fromAccount) {
            this.invalidate("fromAccount", "Debit transaction must be associated with a source account")
        }
    }
})

const transactionModel = mongoose.model("transaction", transactionSchema)


module.exports = transactionModel   