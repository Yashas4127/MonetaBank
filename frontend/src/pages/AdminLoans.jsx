import { useCallback, useEffect, useMemo, useState } from "react"
import {
  BadgeIndianRupee,
  Check,
  CheckCircle2,
  ClipboardList,
  Clock,
  Landmark,
  Receipt,
  Search,
  ShieldCheck,
  XCircle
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
  Pagination,
  StatusBadge
} from "../components/ui"
import { calculateEmiPreview } from "../utils/emi"

export function AdminLoans() {
  const [sectionTab, setSectionTab] = useState("applications") // applications | repayments
  const [stats, setStats] = useState({
    totalApplications: 0,
    pendingApplications: 0,
    approvedLoans: 0,
    rejectedLoans: 0,
    activeLoans: 0,
    completedLoans: 0,
    totalDisbursedAmount: 0,
    totalOutstandingAmount: 0,
    totalRepaidAmount: 0
  })

  // Applications state
  const [loans, setLoans] = useState([])
  const [loanPagination, setLoanPagination] = useState(null)
  const [loanPage, setLoanPage] = useState(1)
  const [statusFilter, setStatusFilter] = useState("")
  const [search, setSearch] = useState("")
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState("")

  // Repayments monitoring state
  const [repayments, setRepayments] = useState([])
  const [repaymentPagination, setRepaymentPagination] = useState(null)
  const [repaymentPage, setRepaymentPage] = useState(1)
  const [repaymentSearch, setRepaymentSearch] = useState("")
  const [repaymentsLoading, setRepaymentsLoading] = useState(false)
  const [repaymentsError, setRepaymentsError] = useState("")

  // Review / detail modal state
  const [reviewTarget, setReviewTarget] = useState(null)
  const [reviewDetail, setReviewDetail] = useState(null)
  const [detailLoading, setDetailLoading] = useState(false)
  const [approveForm, setApproveForm] = useState({ approvedAmount: "", interestRate: "10.5", durationMonths: "12" })
  const [rejectReason, setRejectReason] = useState("")
  const [actionMode, setActionMode] = useState("approve") // approve | reject
  const [actionBusy, setActionBusy] = useState(false)
  const [actionError, setActionError] = useState("")
  const [actionSuccess, setActionSuccess] = useState("")

  const loadLoans = useCallback(async () => {
    setLoading(true)
    setError("")
    try {
      const { data } = await api.get("/admin/loans", {
        params: {
          page: loanPage,
          limit: 15,
          status: statusFilter || undefined,
          search: search || undefined
        }
      })
      setLoans(data.loans || [])
      setLoanPagination(data.pagination || null)
      if (data.stats) setStats(data.stats)
    } catch (requestError) {
      setError(getErrorMessage(requestError))
    } finally {
      setLoading(false)
    }
  }, [loanPage, statusFilter, search])

  const loadRepayments = useCallback(async () => {
    setRepaymentsLoading(true)
    setRepaymentsError("")
    try {
      const { data } = await api.get("/admin/loans/repayments", {
        params: {
          page: repaymentPage,
          limit: 15,
          search: repaymentSearch || undefined
        }
      })
      setRepayments(data.repayments || [])
      setRepaymentPagination(data.pagination || null)
    } catch (requestError) {
      setRepaymentsError(getErrorMessage(requestError))
    } finally {
      setRepaymentsLoading(false)
    }
  }, [repaymentPage, repaymentSearch])

  useEffect(() => {
    loadLoans()
  }, [loadLoans])

  useEffect(() => {
    if (sectionTab === "repayments") {
      loadRepayments()
    }
  }, [sectionTab, loadRepayments])

  async function openReviewModal(loan, initialMode = "approve") {
    setActionError("")
    setActionMode(initialMode)
    setRejectReason("")
    setApproveForm({
      approvedAmount: String(loan.requestedAmount),
      interestRate: "10.5",
      durationMonths: String(loan.durationMonths)
    })
    setReviewTarget(loan)
    setReviewDetail(null)
    setDetailLoading(true)
    try {
      const { data } = await api.get(`/admin/loans/${loan._id}`)
      setReviewDetail(data)
    } catch {
      // Fall back to row loan data
    } finally {
      setDetailLoading(false)
    }
  }

  function closeReviewModal() {
    if (actionBusy) return
    setReviewTarget(null)
    setReviewDetail(null)
    setActionError("")
  }

  const emiPreview = useMemo(() => {
    return calculateEmiPreview(
      approveForm.approvedAmount,
      approveForm.interestRate,
      approveForm.durationMonths
    )
  }, [approveForm.approvedAmount, approveForm.interestRate, approveForm.durationMonths])

  async function handleApprove(event) {
    event.preventDefault()
    if (!reviewTarget) return
    setActionError("")
    setActionSuccess("")

    const approvedAmount = Number(approveForm.approvedAmount)
    const interestRate = Number(approveForm.interestRate)
    const durationMonths = Number.parseInt(approveForm.durationMonths, 10)

    if (!Number.isFinite(approvedAmount) || approvedAmount <= 0 || approvedAmount > Number(reviewTarget.requestedAmount)) {
      setActionError(`Approved amount must be greater than ₹0 and at most ${formatMoney(reviewTarget.requestedAmount)}.`)
      return
    }
    if (!Number.isFinite(interestRate) || interestRate < 0 || interestRate > 100) {
      setActionError("Interest rate must be between 0% and 100%.")
      return
    }
    if (!Number.isInteger(durationMonths) || durationMonths < 1 || durationMonths > 360) {
      setActionError("Repayment duration must be between 1 and 360 months.")
      return
    }

    setActionBusy(true)
    try {
      const { data } = await api.post(`/admin/loans/${reviewTarget._id}/approve`, {
        approvedAmount,
        interestRate,
        durationMonths
      })
      setReviewTarget(null)
      setActionSuccess(data.message)
      await loadLoans()
    } catch (requestError) {
      setActionError(getErrorMessage(requestError))
    } finally {
      setActionBusy(false)
    }
  }

  async function handleReject(event) {
    event.preventDefault()
    if (!reviewTarget) return
    setActionError("")
    setActionSuccess("")
    setActionBusy(true)
    try {
      const { data } = await api.post(`/admin/loans/${reviewTarget._id}/reject`, {
        reason: rejectReason.trim()
      })
      setReviewTarget(null)
      setActionSuccess(data.message)
      await loadLoans()
    } catch (requestError) {
      setActionError(getErrorMessage(requestError))
    } finally {
      setActionBusy(false)
    }
  }

  const activeLoan = reviewDetail?.loan || reviewTarget

  return <div className="page-stack admin-page">
    <PageHeading
      eyebrow="LENDING ADMINISTRATION"
      title="Loan management"
      description="Review customer loan applications, assign interest rates and tenure, disburse approved loans, and monitor repayments."
      action={<span className="record-count"><Landmark size={16} /> {stats.totalApplications} total applications</span>}
    />

    {actionSuccess && <div className="success-banner" role="status"><Check size={17} /><span><strong>{actionSuccess}</strong></span></div>}

    {/* Required 6+ Admin Loan Metrics */}
    <div className="admin-metrics-6">
      <MetricCard label="Total loan applications" value={stats.totalApplications.toLocaleString("en-IN")} note={`${stats.completedLoans} completed loans`} icon={ClipboardList} tone="blue" />
      <MetricCard label="Pending applications" value={stats.pendingApplications.toLocaleString("en-IN")} note="Awaiting admin decision" icon={Clock} tone="orange" />
      <MetricCard label="Approved loans" value={stats.approvedLoans.toLocaleString("en-IN")} note="Active + completed approvals" icon={CheckCircle2} tone="green" />
      <MetricCard label="Rejected loans" value={stats.rejectedLoans.toLocaleString("en-IN")} note="Declined applications" icon={XCircle} tone="orange" />
      <MetricCard label="Active loans" value={stats.activeLoans.toLocaleString("en-IN")} note={`Outstanding ${formatMoney(stats.totalOutstandingAmount)}`} icon={Landmark} tone="blue" />
      <MetricCard label="Total loan amount disbursed" value={formatMoney(stats.totalDisbursedAmount)} note={`Repaid ${formatMoney(stats.totalRepaidAmount)}`} icon={BadgeIndianRupee} tone="green" />
    </div>

    <div className="tab-bar" role="tablist" aria-label="Admin loan sections">
      <button
        type="button"
        role="tab"
        aria-selected={sectionTab === "applications"}
        className={`tab-button ${sectionTab === "applications" ? "active" : ""}`}
        onClick={() => setSectionTab("applications")}
      >
        Loan Application Management ({stats.totalApplications})
      </button>
      <button
        type="button"
        role="tab"
        aria-selected={sectionTab === "repayments"}
        className={`tab-button ${sectionTab === "repayments" ? "active" : ""}`}
        onClick={() => setSectionTab("repayments")}
      >
        Loan Repayment Monitoring ({stats.totalRepaymentsCount || 0})
      </button>
    </div>

    {sectionTab === "applications" ? (
      <section className="panel table-panel" aria-label="Loan application management">
        <div className="filter-bar">
          <div className="search-field">
            <Search size={17} />
            <input
              placeholder="Search by loan ID, customer name, email, or purpose"
              value={search}
              onChange={e => { setSearch(e.target.value); setLoanPage(1) }}
            />
          </div>
          <select
            className="select-control"
            aria-label="Filter loan applications by status"
            value={statusFilter}
            onChange={e => { setStatusFilter(e.target.value); setLoanPage(1) }}
          >
            <option value="">All statuses</option>
            <option value="PENDING">Pending</option>
            <option value="ACTIVE">Active</option>
            <option value="COMPLETED">Completed</option>
            <option value="REJECTED">Rejected</option>
            <option value="APPROVED">Approved</option>
          </select>
        </div>

        {loading ? <Loading /> : error ? <ErrorState message={error} onRetry={loadLoans} /> : loans.length ? (
          <>
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Loan ID</th>
                    <th>Customer</th>
                    <th>Purpose</th>
                    <th>Requested</th>
                    <th>Approved / Terms</th>
                    <th>Outstanding</th>
                    <th>Applied</th>
                    <th>Status</th>
                    <th>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {loans.map(loan => (
                    <tr key={loan._id} className="clickable-row" onClick={() => openReviewModal(loan)}>
                      <td><span className="reference">{loan.loanId}</span></td>
                      <td>
                        <div className="customer-cell">
                          <span className="table-avatar">{loan.customerId?.name?.slice(0, 1)?.toUpperCase() || "?"}</span>
                          <span>
                            <strong>{loan.customerId?.name || "Unknown"}</strong>
                            <small>{loan.customerId?.email}</small>
                          </span>
                        </div>
                      </td>
                      <td>
                        <strong>{loan.loanPurpose}</strong>
                        <small style={{ display: "block", color: "#8d98a8" }}>{loan.durationMonths} months</small>
                      </td>
                      <td>{formatMoney(loan.requestedAmount)}</td>
                      <td>
                        {loan.approvedAmount != null
                          ? `${formatMoney(loan.approvedAmount)} · ${loan.interestRate}%`
                          : "—"}
                      </td>
                      <td className="amount">
                        {loan.status === "ACTIVE" || loan.status === "COMPLETED"
                          ? formatMoney(loan.outstandingAmount)
                          : "—"}
                      </td>
                      <td>{formatDate(loan.applicationDate || loan.createdAt)}</td>
                      <td><StatusBadge status={loan.status} /></td>
                      <td onClick={e => e.stopPropagation()}>
                        {loan.status === "PENDING" ? (
                          <div className="action-row">
                            <button type="button" className="table-action" style={{ background: "#e8f7f0", color: "#127d5c" }} onClick={() => openReviewModal(loan, "approve")}>Approve</button>
                            <button type="button" className="table-action" style={{ background: "#fff0ee", color: "#b14f4a" }} onClick={() => openReviewModal(loan, "reject")}>Reject</button>
                          </div>
                        ) : (
                          <button type="button" className="table-action" onClick={() => openReviewModal(loan)}>Details</button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <Pagination pagination={loanPagination} onPage={setLoanPage} />
          </>
        ) : (
          <EmptyState title="No loan applications found" detail="Try adjusting your search or status filter." />
        )}
      </section>
    ) : (
      <section className="panel table-panel" aria-label="Loan repayment monitoring">
        <div className="filter-bar">
          <div className="search-field">
            <Search size={17} />
            <input
              placeholder="Search by repayment ID, loan ID, or customer"
              value={repaymentSearch}
              onChange={e => { setRepaymentSearch(e.target.value); setRepaymentPage(1) }}
            />
          </div>
        </div>

        {repaymentsLoading ? <Loading /> : repaymentsError ? <ErrorState message={repaymentsError} onRetry={loadRepayments} /> : repayments.length ? (
          <>
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Repayment ID</th>
                    <th>Customer</th>
                    <th>Loan</th>
                    <th>Account</th>
                    <th>Tx reference</th>
                    <th>Date</th>
                    <th>Status</th>
                    <th className="align-right">Remaining</th>
                    <th className="align-right">Amount</th>
                  </tr>
                </thead>
                <tbody>
                  {repayments.map(rep => (
                    <tr key={rep._id}>
                      <td><span className="reference">{rep.repaymentId}</span></td>
                      <td>
                        <div className="customer-cell">
                          <span className="table-avatar">{rep.customerId?.name?.slice(0, 1)?.toUpperCase() || "?"}</span>
                          <span>
                            <strong>{rep.customerId?.name || "Unknown"}</strong>
                            <small>{rep.customerId?.email}</small>
                          </span>
                        </div>
                      </td>
                      <td>
                        <strong>{rep.loanId?.loanId || "—"}</strong>
                        <small style={{ display: "block", color: "#8d98a8" }}>{rep.loanId?.loanPurpose || ""}</small>
                      </td>
                      <td>{rep.accountId?.accountNumber || "—"}</td>
                      <td className="reference">{rep.transactionId?.idempotencyKey?.slice(0, 14) || "—"}</td>
                      <td>{formatDate(rep.repaymentDate)}</td>
                      <td><StatusBadge status={rep.status} /></td>
                      <td className="align-right">{formatMoney(rep.remainingOutstanding)}</td>
                      <td className="align-right amount amount-positive">{formatMoney(rep.amount)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <Pagination pagination={repaymentPagination} onPage={setRepaymentPage} />
          </>
        ) : (
          <EmptyState title="No repayments recorded yet" detail="Customer loan repayments will appear here for monitoring." />
        )}
      </section>
    )}

    <div className="admin-security-note">
      <span><ShieldCheck size={16} /></span> Loan approvals atomically disburse simulated funds into the customer&apos;s verified ledger and log the approving administrator.
    </div>

    {/* Admin Review / Details Modal */}
    <DialogModal
      open={Boolean(reviewTarget)}
      onClose={closeReviewModal}
      titleId="admin-loan-modal-title"
      busy={actionBusy}
    >
      <button type="button" className="modal-close" disabled={actionBusy} onClick={closeReviewModal} aria-label="Close">×</button>
      {activeLoan && (
        <>
          <div className="eyebrow">LOAN APPLICATION · {activeLoan.loanId}</div>
          <h2 id="admin-loan-modal-title">{formatMoney(activeLoan.requestedAmount)} · {activeLoan.loanPurpose}</h2>
          <p className="modal-subtitle">
            Applicant: {activeLoan.customerId?.name} ({activeLoan.customerId?.email}) · Applied {formatDate(activeLoan.applicationDate || activeLoan.createdAt)}
          </p>

          <div className="detail-rows" style={{ marginBottom: 14 }}>
            <div><span>Status</span><StatusBadge status={activeLoan.status} /></div>
            <div><span>Disbursement account</span><strong>{activeLoan.accountId?.accountNumber || "Customer active account"} ({activeLoan.accountId?.status || "ACTIVE"})</strong></div>
            <div><span>Requested duration</span><strong>{activeLoan.durationMonths} months</strong></div>
            <div><span>Purpose description</span><strong>{activeLoan.description}</strong></div>
            {activeLoan.approvedBy && (
              <div><span>Approved by / date</span><strong>{activeLoan.approvedBy.name} · {formatDate(activeLoan.approvalDate, { hour: "2-digit", minute: "2-digit" })}</strong></div>
            )}
            {activeLoan.rejectedBy && (
              <div><span>Rejected by / date</span><strong>{activeLoan.rejectedBy.name} · {formatDate(activeLoan.rejectionDate, { hour: "2-digit", minute: "2-digit" })}</strong></div>
            )}
            {activeLoan.rejectionReason && (
              <div><span>Rejection reason</span><strong>{activeLoan.rejectionReason}</strong></div>
            )}
            {activeLoan.approvedAmount != null && (
              <>
                <div><span>Approved amount</span><strong>{formatMoney(activeLoan.approvedAmount)}</strong></div>
                <div><span>Interest rate</span><strong>{activeLoan.interestRate}% p.a.</strong></div>
                <div><span>Monthly EMI</span><strong>{formatMoney(activeLoan.monthlyEMI)}</strong></div>
                <div><span>Total repayment</span><strong>{formatMoney(activeLoan.totalRepaymentAmount)}</strong></div>
                <div><span>Outstanding balance</span><strong>{formatMoney(activeLoan.outstandingAmount)}</strong></div>
              </>
            )}
          </div>

          {activeLoan.status === "PENDING" ? (
            <>
              <div className="tab-bar" style={{ marginBottom: 12 }}>
                <button
                  type="button"
                  className={`tab-button ${actionMode === "approve" ? "active" : ""}`}
                  onClick={() => { setActionMode("approve"); setActionError("") }}
                >
                  Approve & Disburse
                </button>
                <button
                  type="button"
                  className={`tab-button ${actionMode === "reject" ? "active" : ""}`}
                  onClick={() => { setActionMode("reject"); setActionError("") }}
                >
                  Reject Application
                </button>
              </div>

              {actionError && <div className="inline-error" role="alert" style={{ marginBottom: 10 }}>{actionError}</div>}

              {actionMode === "approve" ? (
                <form className="loan-form" onSubmit={handleApprove}>
                  <label htmlFor="admin-approved-amount">
                    Approved amount (₹ · max {formatMoney(activeLoan.requestedAmount)})
                    <input
                      id="admin-approved-amount"
                      type="number"
                      min="1"
                      max={activeLoan.requestedAmount}
                      step="0.01"
                      required
                      value={approveForm.approvedAmount}
                      onChange={e => setApproveForm({ ...approveForm, approvedAmount: e.target.value })}
                    />
                  </label>
                  <label htmlFor="admin-interest-rate">
                    Annual interest rate (% p.a.)
                    <input
                      id="admin-interest-rate"
                      type="number"
                      min="0"
                      max="100"
                      step="0.01"
                      required
                      value={approveForm.interestRate}
                      onChange={e => setApproveForm({ ...approveForm, interestRate: e.target.value })}
                    />
                  </label>
                  <label htmlFor="admin-duration-months">
                    Repayment duration (months)
                    <input
                      id="admin-duration-months"
                      type="number"
                      min="1"
                      max="360"
                      step="1"
                      required
                      value={approveForm.durationMonths}
                      onChange={e => setApproveForm({ ...approveForm, durationMonths: e.target.value })}
                    />
                  </label>

                  {emiPreview && (
                    <div className="emi-preview-box">
                      <div><span>Calculated Monthly EMI</span><strong>{formatMoney(emiPreview.monthlyEMI)} / month</strong></div>
                      <div><span>Total Interest</span><strong>{formatMoney(emiPreview.totalInterest)}</strong></div>
                      <div><span>Total Repayment Amount</span><strong>{formatMoney(emiPreview.totalRepaymentAmount)}</strong></div>
                    </div>
                  )}

                  <div className="review-actions" style={{ marginTop: 8 }}>
                    <button type="button" className="button button-quiet" disabled={actionBusy} onClick={closeReviewModal}>Cancel</button>
                    <button type="submit" className="button button-approve" disabled={actionBusy}>
                      {actionBusy ? "Disbursing…" : "Approve & disburse loan"}
                    </button>
                  </div>
                </form>
              ) : (
                <form className="loan-form" onSubmit={handleReject}>
                  <label htmlFor="admin-reject-reason">
                    Rejection reason (optional)
                    <textarea
                      id="admin-reject-reason"
                      maxLength={300}
                      placeholder="Explain why this application is being rejected"
                      value={rejectReason}
                      onChange={e => setRejectReason(e.target.value)}
                    />
                  </label>
                  <div className="review-actions" style={{ marginTop: 8 }}>
                    <button type="button" className="button button-quiet" disabled={actionBusy} onClick={closeReviewModal}>Cancel</button>
                    <button type="submit" className="button button-danger" disabled={actionBusy}>
                      {actionBusy ? "Rejecting…" : "Confirm rejection"}
                    </button>
                  </div>
                </form>
              )}
            </>
          ) : (
            <>
              <h3>Repayments ({reviewDetail?.repayments?.length || 0})</h3>
              {detailLoading ? <Loading label="Loading repayment history" /> : reviewDetail?.repayments?.length ? (
                <div className="modal-account-list">
                  {reviewDetail.repayments.map(rep => (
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
                <p className="modal-subtitle">No repayments recorded for this loan.</p>
              )}
            </>
          )}
        </>
      )}
    </DialogModal>
  </div>
}
