export function calculateEmiPreview(principalAmount, annualInterestRate, durationMonths) {
  const principal = Number(principalAmount)
  const annualRate = Number(annualInterestRate)
  const months = Number.parseInt(durationMonths, 10)

  if (!Number.isFinite(principal) || principal <= 0 || !Number.isInteger(months) || months < 1 || !Number.isFinite(annualRate) || annualRate < 0) {
    return null
  }

  if (annualRate === 0) {
    const monthlyEMI = Math.round(((principal / months) + Number.EPSILON) * 100) / 100
    const totalRepaymentAmount = Math.round((principal + Number.EPSILON) * 100) / 100
    return {
      monthlyEMI,
      totalRepaymentAmount,
      totalInterest: 0
    }
  }

  const monthlyRate = annualRate / (12 * 100)
  const growthFactor = Math.pow(1 + monthlyRate, months)
  const rawEmi = (principal * monthlyRate * growthFactor) / (growthFactor - 1)
  const monthlyEMIPaise = Math.round((rawEmi + Number.EPSILON) * 100)
  const monthlyEMI = Number((monthlyEMIPaise / 100).toFixed(2))
  const totalRepaymentAmount = Number(((monthlyEMIPaise * months) / 100).toFixed(2))
  const totalInterest = Number(Math.max(0, totalRepaymentAmount - principal).toFixed(2))

  return {
    monthlyEMI,
    totalRepaymentAmount,
    totalInterest
  }
}
