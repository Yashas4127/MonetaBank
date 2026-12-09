const mongoose = require("mongoose")
const { randomInt } = require("crypto")

const LOAN_PURPOSES = ["Education", "Personal", "Medical", "Business", "Home", "Other"]
const LOAN_STATUSES = ["PENDING", "APPROVED", "REJECTED", "ACTIVE", "COMPLETED"]

const loanSchema = new mongoose.Schema({
    loanId: {
        type: String,
        required: true,
        unique: true,
        index: true
    },
    customerId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: "user",
        required: [true, "Customer is required"],
        index: true
    },
    accountId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: "account",
        required: [true, "Target customer account is required"],
        index: true
    },
    requestedAmount: {
        type: Number,
        required: [true, "Requested amount is required"],
        min: [1, "Requested amount must be greater than zero"]
    },
    approvedAmount: {
        type: Number,
        default: null,
        min: [0, "Approved amount cannot be negative"]
    },
    interestRate: {
        type: Number,
        default: null,
        min: [0, "Interest rate cannot be negative"]
    },
    durationMonths: {
        type: Number,
        required: [true, "Duration in months is required"],
        min: [1, "Duration must be at least 1 month"],
        max: [360, "Duration cannot exceed 360 months"]
    },
    loanPurpose: {
        type: String,
        enum: {
            values: LOAN_PURPOSES,
            message: "Invalid loan purpose"
        },
        required: [true, "Loan purpose is required"]
    },
    description: {
        type: String,
        required: [true, "Description explaining loan purpose is required"],
        trim: true,
        minlength: [5, "Description must be at least 5 characters"],
        maxlength: [500, "Description cannot exceed 500 characters"]
    },
    status: {
        type: String,
        enum: {
            values: LOAN_STATUSES,
            message: "Invalid loan status"
        },
        default: "PENDING",
        index: true
    },
    totalRepaymentAmount: {
        type: Number,
        default: 0,
        min: [0, "Total repayment amount cannot be negative"]
    },
    monthlyEMI: {
        type: Number,
        default: 0,
        min: [0, "Monthly EMI cannot be negative"]
    },
    outstandingAmount: {
        type: Number,
        default: 0,
        min: [0, "Outstanding amount cannot be negative"]
    },
    applicationDate: {
        type: Date,
        default: Date.now
    },
    approvalDate: {
        type: Date,
        default: null
    },
    approvedBy: {
        type: mongoose.Schema.Types.ObjectId,
        ref: "user",
        default: null
    },
    rejectedBy: {
        type: mongoose.Schema.Types.ObjectId,
        ref: "user",
        default: null
    },
    rejectionDate: {
        type: Date,
        default: null
    },
    rejectionReason: {
        type: String,
        trim: true,
        maxlength: 300,
        default: ""
    },
    disbursementTransactionId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: "transaction",
        default: null
    },
    completedDate: {
        type: Date,
        default: null
    },
    repaymentVersion: {
        type: Number,
        default: 0,
        select: false
    }
}, {
    timestamps: true
})

loanSchema.index({ customerId: 1, status: 1, createdAt: -1 })

loanSchema.statics.generateLoanId = async function () {
    const year = new Date().getFullYear()
    for (let attempt = 0; attempt < 10; attempt += 1) {
        const suffix = randomInt(100000, 999999)
        const loanId = `LN-${year}-${suffix}`
        if (!await this.exists({ loanId })) {
            return loanId
        }
    }
    throw new Error("Unable to generate a unique loan ID")
}

const loanModel = mongoose.model("loan", loanSchema)

module.exports = loanModel
module.exports.LOAN_PURPOSES = LOAN_PURPOSES
module.exports.LOAN_STATUSES = LOAN_STATUSES
