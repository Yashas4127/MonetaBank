/**
 * Decimal-safe monetary and EMI calculation helpers using integer paise arithmetic.
 */

function toPaise(value) {
    const num = Number(value)
    if (!Number.isFinite(num)) {
        return NaN
    }
    return Math.round((num + Number.EPSILON) * 100)
}

function fromPaise(paise) {
    return Number((paise / 100).toFixed(2))
}

function roundMoney(value) {
    const paise = toPaise(value)
    if (Number.isNaN(paise)) {
        return NaN
    }
    return fromPaise(paise)
}

function hasAtMostTwoDecimals(value) {
    if (typeof value === "number") {
        if (!Number.isFinite(value)) return false
        return Math.abs(value * 100 - Math.round(value * 100)) < 1e-6
    }
    if (typeof value === "string") {
        const trimmed = value.trim()
        if (!trimmed) return false
        return /^\d+(\.\d{1,2})?$/.test(trimmed)
    }
    return false
}

/**
 * Standard EMI formula:
 * EMI = P * r * (1 + r)^n / ((1 + r)^n - 1)
 * Where P = principal, r = monthly interest rate (annualRate / 12 / 100), n = months.
 */
function calculateLoanTerms(principalAmount, annualInterestRate, durationMonths) {
    const principalPaise = toPaise(principalAmount)
    const principal = fromPaise(principalPaise)
    const months = Number.parseInt(durationMonths, 10)
    const annualRate = Number(annualInterestRate)

    if (!Number.isFinite(principal) || principal <= 0) {
        throw new Error("Principal amount must be greater than zero")
    }
    if (!Number.isInteger(months) || months < 1) {
        throw new Error("Duration must be at least 1 month")
    }
    if (!Number.isFinite(annualRate) || annualRate < 0) {
        throw new Error("Interest rate cannot be negative")
    }

    if (annualRate === 0) {
        const baseEmiPaise = Math.floor(principalPaise / months)
        const monthlyEMI = fromPaise(baseEmiPaise)
        // Use exact principal as total repayment for 0% interest
        return {
            principal,
            annualRate: 0,
            durationMonths: months,
            monthlyEMI: roundMoney(principal / months),
            totalRepaymentAmount: principal
        }
    }

    const monthlyRate = annualRate / (12 * 100)
    const growthFactor = Math.pow(1 + monthlyRate, months)
    const rawEmi = (principal * monthlyRate * growthFactor) / (growthFactor - 1)
    const monthlyEMIPaise = toPaise(rawEmi)
    const monthlyEMI = fromPaise(monthlyEMIPaise)
    const totalRepaymentAmount = fromPaise(monthlyEMIPaise * months)

    return {
        principal,
        annualRate: Number(annualRate.toFixed(4)),
        durationMonths: months,
        monthlyEMI,
        totalRepaymentAmount
    }
}

module.exports = {
    toPaise,
    fromPaise,
    roundMoney,
    hasAtMostTwoDecimals,
    calculateLoanTerms
}
