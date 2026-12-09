import { useCallback, useEffect, useState } from "react"
import { Link } from "react-router-dom"
import {
  BadgeIndianRupee,
  Building2,
  CalendarClock,
  Check,
  CheckCircle2,
  ClipboardList,
  CreditCard,
  Eye,
  Info,
  Landmark,
  Plus,
  Receipt,
  ShieldCheck,
  Wallet
} from "lucide-react"
import api, { getErrorMessage } from "../api/client"
import {
  DialogModal,
  EmptyState,
  ErrorState,
  formatDate,
  formatMoney,
  Loading,
  MetricCard,
  PageHeading,
  StatusBadge
} from "../components/ui"

const LOAN_PURPOSES = ["Education", "Personal", "Medical", "Business", "Home", "Other"]
const DURATION_OPTIONS = [6, 12, 18, 24, 36, 48, 60]

export function LoansPage() {
  const [accounts, setAccounts] = useState([])
  const [loans, setLoans] = useState([])
  const [repayments, setRepayments] = useState([])
  const [summary, setSummary] = useState({
    totalLoans: 0,
    pendingCount: 0,
    activeCount: 0,
    completedCount: 0,
    rejectedCount: 0,
    totalOutstanding: 0,
    totalMonthlyEMI: 0,
    totalRepaid: 0
  })
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState("")
  const [statusFilter, setStatusFilter] = useState("ALL")

  // Loan application form state
  const [form, setForm] = useState({
    accountId: "",
    requestedAmount: "",
    durationMonths: "12",
    loanPurpose: "Education",
    description: ""
  })
  const [applyError, setApplyError] = useState("")
  const [applySuccess, setApplySuccess] = useState("")
  const [applying, setApplying] = useState(false)

  // Repayment modal state
  const [repayLoanTarget, setRepayLoanTarget] = useState(null)
  const [repayForm, setRepayForm] = useState({ accountId: "", amount: "" })
  const [repayError, setRepayError] = useState("")
  const [repaySuccess, setRepaySuccess] = useState("")
  const [repaying, setRepaying] = useState(false)

  // Loan detail modal state
  const [detailData, setDetailData] = useState(null)
  const [detailLoading, setDetailLoading] = useState(false)

  const loadData = useCallback(async () => {
    setError("")
    try {
      const [accRes, loanRes] = await Promise.all([
        api.get("/accounts"),
        api.get("/loans")
      ])
      const accs = accRes.data.accounts || []
      setAccounts(accs)
      setLoans(loanRes.data.loans || [])
      setRepayments(loanRes.data.repayments || [])
      if (loanRes.data.summary) setSummary(loanRes.data.summary)

      const firstActive = accs.find(a => a.status === "ACTIVE")
      if (firstActive) {
        setForm(prev => (prev.accountId ? prev : { ...prev, accountId: firstActive._id }))
      }
    } catch (requestError) {
      setError(getErrorMessage(requestError))
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    loadData()
  }, [loadData])

  const activeAccounts = accounts.filter(a => a.status === "ACTIVE")
  const totalBalance = activeAccounts.reduce((sum, a) => sum + Number(a.balance || 0), 0)
  const activeLoans = loans.filter(l => l.status === "ACTIVE")
  const filteredLoans = statusFilter === "ALL" ? loans : loans.filter(l => l.status === statusFilter)

  async function handleApplySubmit(event) {
    event.preventDefault()
    setApplyError("")
    setApplySuccess("")

    const amount = Number(form.requestedAmount)
    const months = Number.parseInt(form.durationMonths, 10)
    if (!form.accountId) {
      setApplyError("Select an active bank account to receive loan disbursement.")
      return
    }
    if (!Number.isFinite(amount) || amount <= 0) {
      setApplyError("Enter a valid loan amount greater than ₹0.")
      return
    }
    if (!Number.isInteger(months) || months < 1 || months > 360) {
      setApplyError("Loan duration must be between 1 and 360 months.")
      return
    }
    if (form.description.trim().length < 5) {
      setApplyError("Please provide at least 5 characters explaining why you need the loan.")
      return
    }

    setApplying(true)
    try {
      const { data } = await api.post("/loans", {
        accountId: form.accountId,
        requestedAmount: amount,
        durationMonths: months,
        loanPurpose: form.loanPurpose,
        description: form.description.trim()
      })
      setApplySuccess(`${data.message} (${data.loan?.loanId})`)
      setForm(prev => ({ ...prev, requestedAmount: "", description: "" }))
      await loadData()
    } catch (requestError) {
      setApplyError(getErrorMessage(requestError))
    } finally {
      setApplying(false)
    }
  }

  function openRepayModal(loan) {
    setRepayError("")
    setRepaySuccess("")
    const defaultAccountId = activeAccounts.some(a => a._id === loan.accountId?._id)
      ? loan.accountId._id
      : activeAccounts[0]?._id || ""
    const suggested = Math.min(Number(loan.monthlyEMI || loan.outstandingAmount), Number(loan.outstandingAmount))
    setRepayForm({
      accountId: defaultAccountId,
      amount: suggested > 0 ? String(suggested) : ""
    })
    setRepayLoanTarget(loan)
  }

  async function handleRepaySubmit(event) {
    event.preventDefault()
    if (!repayLoanTarget) return
    setRepayError("")
    setRepaySuccess("")

    const amount = Number(repayForm.amount)
    if (!repayForm.accountId) {
      setRepayError("Select an active account to debit.")
      return
    }
    if (!Number.isFinite(amount) || amount <= 0) {
      setRepayError("Enter a valid repayment amount greater than zero.")
      return
    }
    if (amount > Number(repayLoanTarget.outstandingAmount)) {
      setRepayError(`Repayment cannot exceed the outstanding balance of ${formatMoney(repayLoanTarget.outstandingAmount)}.`)
      return
    }

    setRepaying(true)
    try {
      const { data } = await api.post(`/loans/${repayLoanTarget._id}/repay`, {
        accountId: repayForm.accountId,
        amount,
        idempotencyKey: `repay-${repayLoanTarget._id}-${crypto.randomUUID()}`
      })
      setRepayLoanTarget(null)
      setRepaySuccess(data.message)
      await loadData()
    } catch (requestError) {
      setRepayError(getErrorMessage(requestError))
    } finally {
      setRepaying(false)
    }
  }

  async function openLoanDetail(loan) {
    setDetailData({ loan, repayments: [] })
    setDetailLoading(true)
    try {
      const { data } = await api.get(`/loans/${loan._id}`)
      setDetailData(data)
    } catch {
      // Keep basic loan info if detail refresh fails
    } finally {
      setDetailLoading(false)
    }
  }

  if (loading) return <Loading label="Loading your loan portfolio" />
  if (error) return <ErrorState message={error} onRetry={loadData} />

  const selectedRepayAccount = activeAccounts.find(a => a._id === repayForm.accountId)

  return <div className="page-stack">
    <PageHeading
      eyebrow="LENDING & CREDIT"
      title="Loans & EMI repayments"
      description="Apply for a loan, track administrator approvals, view EMI schedules, and simulate repayments."
      action={<div className="date-pill"><Wallet size={14} /> Active Balance: {formatMoney(totalBalance)}</div>}
    />

    <div className="demo-banner" role="note">
      <Info size={17} />
      <div>
        <strong>Simulated Banking & Loan Environment</strong>
        Loan disbursements and EMI repayments are simulated transactions against your Moneta ledger. Submitted applications start as PENDING and are credited only after administrator approval.
      </div>
    </div>

    {repaySuccess && <div className="success-banner" role="status"><Check size={17} /><span><strong>{repaySuccess}</strong></span></div>}

    <div className="metrics-grid admin-metrics">
      <MetricCard label="Available balance" value={formatMoney(totalBalance)} note={`${activeAccounts.length} active ${activeAccounts.length === 1 ? "account" : "accounts"}`} icon={CreditCard} tone="blue" />
      <MetricCard label="Active loan outstanding" value={formatMoney(summary.totalOutstanding)} note={`${summary.activeCount} active ${summary.activeCount === 1 ? "loan" : "loans"}`} icon={Landmark} tone="orange" />
      <MetricCard label="Monthly EMI commitment" value={formatMoney(summary.totalMonthlyEMI)} note="Across active loans" icon={CalendarClock} tone="blue" />
      <MetricCard label="Total repaid" value={formatMoney(summary.totalRepaid)} note={`${summary.completedCount} completed · ${summary.pendingCount} pending`} icon={CheckCircle2} tone="green" />
    </div>

    <div className="loans-grid">
      {/* Apply for Loan Section */}
      <section className="panel loan-form-panel" aria-labelledby="apply-loan-heading">
        <div className="transfer-heading">
          <span className="transfer-emblem"><Landmark size={20} /></span>
          <div>
            <h2 id="apply-loan-heading">Apply for a loan</h2>
            <p>Applications are reviewed by a bank administrator before disbursement.</p>
          </div>
        </div>

        {applySuccess && <div className="success-banner" role="status"><Check size={17} /><span><strong>{applySuccess}</strong><small>Status: PENDING · Balance is credited only after approval.</small></span></div>}
        {applyError && <div className="inline-error" role="alert">{applyError}</div>}

        {!activeAccounts.length ? (
          <EmptyState
            title="Open an active account first"
            detail="You need an active bank account (with at least ₹5,000 initial deposit) before applying for a loan."
            action={<Link className="button button-primary button-small" to="/accounts"><Plus size={15} /> Open account</Link>}
          />
        ) : (
          <form className="loan-form" onSubmit={handleApplySubmit}>
            <label htmlFor="loan-account">
              Disbursement account
              <select
                id="loan-account"
                name="accountId"
                required
                value={form.accountId}
                onChange={e => setForm({ ...form, accountId: e.target.value })}
              >
                {activeAccounts.map(acc => (
                  <option key={acc._id} value={acc._id}>
                    {acc.accountNumber} · {formatMoney(acc.balance, acc.currency)}
                  </option>
                ))}
              </select>
            </label>

            <label htmlFor="loan-amount">
              Requested loan amount (₹)
              <input
                id="loan-amount"
                name="requestedAmount"
                type="number"
                min="1"
                step="0.01"
                required
                placeholder="e.g. 50000"
                value={form.requestedAmount}
                onChange={e => setForm({ ...form, requestedAmount: e.target.value })}
              />
            </label>

            <label htmlFor="loan-duration">
              Preferred repayment duration (months)
              <select
                id="loan-duration"
                name="durationMonths"
                required
                value={form.durationMonths}
                onChange={e => setForm({ ...form, durationMonths: e.target.value })}
              >
                {DURATION_OPTIONS.map(m => (
                  <option key={m} value={m}>{m} months ({(m / 12).toFixed(m % 12 === 0 ? 0 : 1)} {m === 12 ? "year" : "years"})</option>
                ))}
              </select>
              <small>Final interest rate and repayment duration are confirmed upon admin approval.</small>
            </label>

            <label htmlFor="loan-purpose">
              Loan purpose
              <select
                id="loan-purpose"
                name="loanPurpose"
                required
                value={form.loanPurpose}
                onChange={e => setForm({ ...form, loanPurpose: e.target.value })}
              >
                {LOAN_PURPOSES.map(purpose => (
                  <option key={purpose} value={purpose}>{purpose}</option>
                ))}
              </select>
            </label>

            <label htmlFor="loan-description">
              Why do you need this loan?
              <textarea
                id="loan-description"
                name="description"
                required
                minLength={5}
                maxLength={500}
                placeholder="Briefly describe your loan requirement (5–500 characters)"
                value={form.description}
                onChange={e => setForm({ ...form, description: e.target.value })}
              />
            </label>

            <div className="transfer-security">
              <ShieldCheck size={17} />
              <span>Submitting creates a PENDING application. No funds are credited until an admin approves it.</span>
            </div>

            <button type="submit" className="button button-primary" disabled={applying}>
              {applying ? "Submitting application…" : "Submit loan application"}
            </button>
          </form>
        )}
      </section>

      {/* Active Loans & EMI / Repayment Details */}
      <section className="panel loan-form-panel" aria-labelledby="active-loans-heading">
        <div className="panel-heading">
          <div>
            <h2 id="active-loans-heading">Active loans & EMI repayment</h2>
            <p>Track EMI terms, remaining balance, and make simulated repayments.</p>
          </div>
          <span className="record-count"><BadgeIndianRupee size={14} /> {activeLoans.length} active</span>
        </div>

        <div className="active-loans-list" style={{ marginTop: 14 }}>
          {activeLoans.length ? activeLoans.map(loan => {
            const totalRepay = Number(loan.totalRepaymentAmount || 0)
            const outstanding = Number(loan.outstandingAmount || 0)
            const repaidAmount = Math.max(0, totalRepay - outstanding)
            const pct = totalRepay > 0 ? Math.min(100, Math.round((repaidAmount / totalRepay) * 100)) : 0

            return (
              <article className="loan-card" key={loan._id}>
                <div className="loan-card-head">
                  <div>
                    <span className="reference">{loan.loanId} · {loan.loanPurpose}</span>
                    <h3>{formatMoney(loan.approvedAmount)} <small style={{ fontSize: 11, fontWeight: 500, color: "#76849a" }}>principal</small></h3>
                    <p>Disbursed to {loan.accountId?.accountNumber || "account"} · {loan.interestRate}% p.a. for {loan.durationMonths} months</p>
                  </div>
                  <StatusBadge status={loan.status} />
                </div>

                <div className="loan-kpis">
                  <div><span>Monthly EMI</span><strong>{formatMoney(loan.monthlyEMI)}</strong></div>
                  <div><span>Interest rate</span><strong>{loan.interestRate}% p.a.</strong></div>
                  <div><span>Total repayment</span><strong>{formatMoney(totalRepay)}</strong></div>
                  <div><span>Outstanding</span><strong>{formatMoney(outstanding)}</strong></div>
                </div>

                <div className="loan-progress-wrap">
                  <div className="loan-progress-meta">
                    <span>Repaid {formatMoney(repaidAmount)} ({pct}%)</span>
                    <span>Remaining {formatMoney(outstanding)}</span>
                  </div>
                  <div className="loan-progress-bar"><div className="loan-progress-fill" style={{ width: `${pct}%` }} /></div>
                </div>

                <div className="loan-card-actions">
                  <span className="loan-card-meta">
                    Approved {formatDate(loan.approvalDate)}{loan.approvedBy?.name ? ` by ${loan.approvedBy.name}` : ""}
                  </span>
                  <div className="action-row">
                    <button type="button" className="button button-quiet button-small" onClick={() => openLoanDetail(loan)}>
                      <Eye size={14} /> Details
                    </button>
                    <button type="button" className="button button-primary button-small" onClick={() => openRepayModal(loan)} disabled={!activeAccounts.length}>
                      <BadgeIndianRupee size={14} /> Pay EMI / Repay
                    </button>
                  </div>
                </div>
              </article>
            )
          }) : (
            <EmptyState
              title="No active loans"
              detail="Once an administrator approves your loan application, it will appear here with EMI details and repayment controls."
            />
          )}
        </div>
      </section>
    </div>

    {/* My Loan Applications & Loan History */}
    <section className="panel table-panel" aria-labelledby="loan-history-heading">
      <div className="panel-heading" style={{ flexWrap: "wrap" }}>
        <div>
          <h2 id="loan-history-heading">My loan applications & loan history</h2>
          <p>Complete history of pending, approved, active, completed, and rejected loans.</p>
        </div>
        <div className="tab-bar" role="tablist" aria-label="Filter loans by status">
          {["ALL", "PENDING", "ACTIVE", "COMPLETED", "REJECTED"].map(st => (
            <button
              key={st}
              type="button"
              role="tab"
              aria-selected={statusFilter === st}
              className={`tab-button ${statusFilter === st ? "active" : ""}`}
              onClick={() => setStatusFilter(st)}
            >
              {st === "ALL" ? `All (${loans.length})` : st}
            </button>
          ))}
        </div>
      </div>

      {filteredLoans.length ? (
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Loan ID</th>
                <th>Purpose</th>
                <th>Requested</th>
                <th>Approved / Rate</th>
                <th>Monthly EMI</th>
                <th>Outstanding</th>
                <th>Applied</th>
                <th>Status</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {filteredLoans.map(loan => (
                <tr key={loan._id} className="clickable-row" onClick={() => openLoanDetail(loan)}>
                  <td><span className="reference">{loan.loanId}</span></td>
                  <td><strong>{loan.loanPurpose}</strong><small style={{ display: "block", color: "#8c97a8" }}>{loan.durationMonths} months</small></td>
                  <td>{formatMoney(loan.requestedAmount)}</td>
                  <td>{loan.approvedAmount != null ? `${formatMoney(loan.approvedAmount)} · ${loan.interestRate}%` : "—"}</td>
                  <td>{loan.monthlyEMI ? formatMoney(loan.monthlyEMI) : "—"}</td>
                  <td className="amount">{loan.status === "ACTIVE" || loan.status === "COMPLETED" ? formatMoney(loan.outstandingAmount) : "—"}</td>
                  <td>{formatDate(loan.applicationDate || loan.createdAt)}</td>
                  <td><StatusBadge status={loan.status} /></td>
                  <td>
                    <div className="action-row" onClick={e => e.stopPropagation()}>
                      <button type="button" className="table-action" onClick={() => openLoanDetail(loan)}>View</button>
                      {loan.status === "ACTIVE" && (
                        <button type="button" className="table-action" style={{ background: "#e8f7f0", color: "#127d5c" }} onClick={() => openRepayModal(loan)}>Repay</button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <EmptyState title="No loan records found" detail={statusFilter === "ALL" ? "Submit a loan application above to get started." : `No loans with ${statusFilter} status.`} />
      )}
    </section>

    {/* Loan Repayment History */}
    <section className="panel table-panel" aria-labelledby="repayment-history-heading">
      <div className="panel-heading">
        <div>
          <h2 id="repayment-history-heading">Loan repayment history</h2>
          <p>Every simulated EMI payment and linked ledger transaction.</p>
        </div>
        <Link className="text-link" to="/transactions">Full transaction history →</Link>
      </div>
      {repayments.length ? (
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Repayment ID</th>
                <th>Loan</th>
                <th>From account</th>
                <th>Tx reference</th>
                <th>Date</th>
                <th>Status</th>
                <th className="align-right">Remaining</th>
                <th className="align-right">Paid</th>
              </tr>
            </thead>
            <tbody>
              {repayments.map(rep => (
                <tr key={rep._id}>
                  <td><span className="reference">{rep.repaymentId}</span></td>
                  <td><strong>{rep.loanId?.loanId || "Loan"}</strong><small style={{ display: "block", color: "#8c97a8" }}>{rep.loanId?.loanPurpose || ""}</small></td>
                  <td>{rep.accountId?.accountNumber || "—"}</td>
                  <td className="reference">{rep.transactionId?.idempotencyKey?.slice(0, 14) || "—"}</td>
                  <td>{formatDate(rep.repaymentDate)}</td>
                  <td><StatusBadge status={rep.status} /></td>
                  <td className="align-right">{formatMoney(rep.remainingOutstanding)}</td>
                  <td className="align-right amount">−{formatMoney(rep.amount)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <EmptyState title="No loan repayments yet" detail="Your EMI repayments will appear here as soon as you make a payment." />
      )}
    </section>

    {/* Simulated Repayment Modal */}
    <DialogModal
      open={Boolean(repayLoanTarget)}
      onClose={() => { if (!repaying) setRepayLoanTarget(null) }}
      titleId="repay-modal-title"
      className="close-account-modal"
      busy={repaying}
    >
      <button type="button" className="modal-close" disabled={repaying} onClick={() => setRepayLoanTarget(null)} aria-label="Close">×</button>
      <div className="info-icon"><Receipt size={19} /></div>
      <div className="eyebrow">SIMULATED LOAN REPAYMENT</div>
      <h2 id="repay-modal-title">Repay {repayLoanTarget?.loanId}</h2>
      <p className="modal-subtitle">
        Monthly EMI: {formatMoney(repayLoanTarget?.monthlyEMI)} · Outstanding: {formatMoney(repayLoanTarget?.outstandingAmount)}
      </p>

      <div className="demo-banner" style={{ marginBottom: 14 }}>
        <Info size={16} />
        <div>
          <strong>Demo Repayment</strong>
          Deducts the selected amount from your Moneta account balance and updates your outstanding loan balance atomically.
        </div>
      </div>

      {repayError && <div className="inline-error" role="alert" style={{ marginBottom: 12 }}>{repayError}</div>}

      <form className="loan-form" onSubmit={handleRepaySubmit}>
        <label htmlFor="repay-account">
          Pay from account
          <select
            id="repay-account"
            required
            value={repayForm.accountId}
            onChange={e => setRepayForm({ ...repayForm, accountId: e.target.value })}
          >
            {activeAccounts.map(acc => (
              <option key={acc._id} value={acc._id}>
                {acc.accountNumber} · Balance {formatMoney(acc.balance, acc.currency)}
              </option>
            ))}
          </select>
        </label>

        <label htmlFor="repay-amount">
          Repayment amount (₹)
          <input
            id="repay-amount"
            type="number"
            min="0.01"
            max={repayLoanTarget?.outstandingAmount || undefined}
            step="0.01"
            required
            autoFocus
            value={repayForm.amount}
            onChange={e => setRepayForm({ ...repayForm, amount: e.target.value })}
          />
          {repayLoanTarget && (
            <div className="preset-chips">
              <button
                type="button"
                className="preset-chip"
                onClick={() => setRepayForm(prev => ({
                  ...prev,
                  amount: String(Math.min(Number(repayLoanTarget.monthlyEMI), Number(repayLoanTarget.outstandingAmount)))
                }))}
              >
                Monthly EMI ({formatMoney(Math.min(Number(repayLoanTarget.monthlyEMI), Number(repayLoanTarget.outstandingAmount)))})
              </button>
              <button
                type="button"
                className="preset-chip"
                onClick={() => setRepayForm(prev => ({ ...prev, amount: String(repayLoanTarget.outstandingAmount) }))}
              >
                Pay Full Outstanding ({formatMoney(repayLoanTarget.outstandingAmount)})
              </button>
            </div>
          )}
        </label>

        {selectedRepayAccount && Number(repayForm.amount) > 0 && (
          <div className="deposit-summary">
            <div><span>Available account balance</span><strong>{formatMoney(selectedRepayAccount.balance)}</strong></div>
            <div><span>Balance after repayment</span><strong>{formatMoney(Math.max(0, Number(selectedRepayAccount.balance) - Number(repayForm.amount)))}</strong></div>
            <div><span>Loan balance after repayment</span><strong>{formatMoney(Math.max(0, Number(repayLoanTarget?.outstandingAmount || 0) - Number(repayForm.amount)))}</strong></div>
          </div>
        )}

        <div className="review-actions" style={{ marginTop: 8 }}>
          <button type="button" className="button button-quiet" disabled={repaying} onClick={() => setRepayLoanTarget(null)}>Cancel</button>
          <button type="submit" className="button button-primary" disabled={repaying}>
            {repaying ? "Processing repayment…" : "Confirm simulated repayment"}
          </button>
        </div>
      </form>
    </DialogModal>

    {/* Loan Detail Modal */}
    <DialogModal
      open={Boolean(detailData)}
      onClose={() => setDetailData(null)}
      titleId="loan-detail-title"
    >
      <button type="button" className="modal-close" onClick={() => setDetailData(null)} aria-label="Close">×</button>
      {detailData?.loan && (
        <>
          <div className="eyebrow">LOAN DETAILS</div>
          <h2 id="loan-detail-title">{detailData.loan.loanId} · {detailData.loan.loanPurpose}</h2>
          <p className="modal-subtitle">{detailData.loan.description}</p>
          <div className="detail-rows">
            <div><span>Status</span><StatusBadge status={detailData.loan.status} /></div>
            <div><span>Requested amount</span><strong>{formatMoney(detailData.loan.requestedAmount)}</strong></div>
            <div><span>Approved amount</span><strong>{detailData.loan.approvedAmount != null ? formatMoney(detailData.loan.approvedAmount) : "Pending approval"}</strong></div>
            <div><span>Interest rate</span><strong>{detailData.loan.interestRate != null ? `${detailData.loan.interestRate}% p.a.` : "Assigned on approval"}</strong></div>
            <div><span>Duration</span><strong>{detailData.loan.durationMonths} months</strong></div>
            <div><span>Monthly EMI</span><strong>{detailData.loan.monthlyEMI ? formatMoney(detailData.loan.monthlyEMI) : "—"}</strong></div>
            <div><span>Total repayment amount</span><strong>{detailData.loan.totalRepaymentAmount ? formatMoney(detailData.loan.totalRepaymentAmount) : "—"}</strong></div>
            <div><span>Outstanding balance</span><strong>{detailData.loan.status === "ACTIVE" || detailData.loan.status === "COMPLETED" ? formatMoney(detailData.loan.outstandingAmount) : "—"}</strong></div>
            <div><span>Disbursement account</span><strong>{detailData.loan.accountId?.accountNumber || "—"}</strong></div>
            <div><span>Application date</span><strong>{formatDate(detailData.loan.applicationDate || detailData.loan.createdAt)}</strong></div>
            {detailData.loan.approvalDate && (
              <div><span>Approved on / by</span><strong>{formatDate(detailData.loan.approvalDate)} · {detailData.loan.approvedBy?.name || "Admin"}</strong></div>
            )}
            {detailData.loan.rejectionDate && (
              <div><span>Rejected on / by</span><strong>{formatDate(detailData.loan.rejectionDate)} · {detailData.loan.rejectedBy?.name || "Admin"}</strong></div>
            )}
            {detailData.loan.rejectionReason && (
              <div><span>Rejection note</span><strong>{detailData.loan.rejectionReason}</strong></div>
            )}
          </div>

          <h3>Repayments ({detailData.repayments?.length || 0})</h3>
          {detailLoading ? <Loading label="Loading repayments" /> : detailData.repayments?.length ? (
            <div className="modal-account-list">
              {detailData.repayments.map(rep => (
                <div key={rep._id}>
                  <span>
                    <strong>{rep.repaymentId}</strong>
                    <small>{formatDate(rep.repaymentDate)} · {rep.accountId?.accountNumber || "Account"}</small>
                  </span>
                  <span className="modal-account-right">
                    <StatusBadge status={rep.status} />
                    <b>{formatMoney(rep.amount)}</b>
                  </span>
                </div>
              ))}
            </div>
          ) : (
            <p className="modal-subtitle" style={{ marginTop: 6 }}>No repayments recorded for this loan yet.</p>
          )}
        </>
      )}
    </DialogModal>
  </div>
}
