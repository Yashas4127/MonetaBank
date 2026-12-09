import { useCallback, useEffect, useMemo, useState } from "react"
import { Link } from "react-router-dom"
import { Activity, ArrowDownLeft, ArrowRight, ArrowUpRight, BadgeIndianRupee, Building2, Check, ChevronRight, Clipboard, CreditCard, Eye, EyeOff, Info, Landmark, Plus, Send, ShieldCheck, WalletCards } from "lucide-react"
import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts"
import api, { getErrorMessage } from "../api/client"
import { useAuth } from "../context/AuthContext"
import { DialogModal, EmptyState, ErrorState, formatDate, formatMoney, Loading, MetricCard, PageHeading, Pagination, StatusBadge, TransactionIcon, TransactionTypeBadge } from "../components/ui"

function useAccounts() {
  const [accounts, setAccounts] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState("")
  const refresh = useCallback(async () => {
    setError("")
    try {
      const { data } = await api.get("/accounts")
      setAccounts(data.accounts || [])
    } catch (requestError) {
      setError(getErrorMessage(requestError))
    } finally {
      setLoading(false)
    }
  }, [])
  useEffect(() => { refresh() }, [refresh])
  return { accounts, loading, error, refresh, setAccounts }
}

function getTransactionSubtitle(transaction) {
  const txType = transaction.type || "TRANSFER"
  if (txType === "INITIAL_DEPOSIT") return "Simulated Initial Deposit · Demo"
  if (txType === "LOAN_DISBURSEMENT") return `Loan Disbursement · ${transaction.loanId?.loanId || "Moneta Bank"}`
  if (txType === "LOAN_REPAYMENT") return `Loan Repayment · ${transaction.loanId?.loanId || "Moneta Bank"}`
  return transaction.direction === "CREDIT"
    ? `From ${transaction.fromAccount?.accountNumber || "account"}`
    : `To ${transaction.toAccount?.accountNumber || "account"}`
}

function TransactionRows({ transactions }) {
  return <div className="table-wrap"><table><thead><tr><th>Transaction</th><th>Type</th><th>Reference</th><th>Date</th><th>Status</th><th className="align-right">Amount</th></tr></thead><tbody>
    {transactions.map(transaction => <tr key={transaction._id}>
      <td><div className="transaction-cell"><TransactionIcon direction={transaction.direction} /><span><strong>{transaction.description || (transaction.direction === "CREDIT" ? "Money received" : "Transfer sent")}</strong><small>{getTransactionSubtitle(transaction)}</small></span></div></td>
      <td><TransactionTypeBadge type={transaction.type} isSimulated={transaction.isSimulated} /></td>
      <td className="reference">{transaction.idempotencyKey?.slice(0, 14) || transaction._id?.slice(-10)}</td>
      <td>{formatDate(transaction.createdAt)}</td><td><StatusBadge status={transaction.status} /></td>
      <td className={`align-right amount ${transaction.direction === "CREDIT" ? "amount-positive" : ""}`}>{transaction.direction === "CREDIT" ? "+" : "−"}{formatMoney(transaction.amount)}</td>
    </tr>)}
  </tbody></table></div>
}

export function Dashboard() {
  const { user } = useAuth()
  const { accounts, loading, error, refresh } = useAccounts()
  const [transactions, setTransactions] = useState([])
  const [txError, setTxError] = useState("")
  const [loans, setLoans] = useState([])
  const [loanSummary, setLoanSummary] = useState({ activeCount: 0, pendingCount: 0, totalOutstanding: 0, totalMonthlyEMI: 0 })
  const [showBalance, setShowBalance] = useState(true)
  const loadTransactions = useCallback(async () => {
    try {
      const { data } = await api.get("/transactions", { params: { limit: 50 } })
      setTransactions(data.transactions || [])
      setTxError("")
    } catch (requestError) {
      setTxError(getErrorMessage(requestError))
    }
  }, [])
  const loadLoans = useCallback(async () => {
    try {
      const { data } = await api.get("/loans")
      setLoans(data.loans || [])
      if (data.summary) setLoanSummary(data.summary)
    } catch {
      // Non-blocking on overview
    }
  }, [])
  useEffect(() => { loadTransactions(); loadLoans() }, [loadTransactions, loadLoans])
  const total = accounts.reduce((sum, account) => sum + Number(account.balance || 0), 0)
  const income = transactions.filter(tx => tx.direction === "CREDIT" && tx.status === "COMPLETED").reduce((sum, tx) => sum + Number(tx.amount), 0)
  const expenses = transactions.filter(tx => tx.direction === "DEBIT" && tx.status === "COMPLETED").reduce((sum, tx) => sum + Number(tx.amount), 0)
  const activeLoans = loans.filter(l => l.status === "ACTIVE")
  const chart = useMemo(() => {
    const months = new Map()
    for (const tx of transactions) {
      const month = new Date(tx.createdAt).toLocaleDateString("en-IN", { month: "short", year: "2-digit" })
      const current = months.get(month) || { month, income: 0, outgoing: 0 }
      if (tx.status === "COMPLETED") current[tx.direction === "CREDIT" ? "income" : "outgoing"] += Number(tx.amount)
      months.set(month, current)
    }
    return [...months.values()].reverse().slice(-6)
  }, [transactions])

  if (loading) return <Loading />
  if (error) return <ErrorState message={error} onRetry={refresh} />

  return <div className="page-stack">
    <PageHeading eyebrow="PERSONAL BANKING" title={`Good ${new Date().getHours() < 12 ? "morning" : new Date().getHours() < 17 ? "afternoon" : "evening"}, ${user?.name?.split(" ")[0] || "there"}`} description="Here’s what’s happening with your money today." action={<div className="date-pill"><span className="online-dot" /> Bank-verified balances</div>} />
    <section className="balance-hero"><div className="balance-copy"><div className="balance-label">TOTAL BALANCE <button className="balance-eye" onClick={() => setShowBalance(!showBalance)} aria-label="Toggle balance visibility">{showBalance ? <Eye size={16} /> : <EyeOff size={16} />}</button></div><div className="balance-total">{showBalance ? formatMoney(total) : "••••••••"}</div><div className="balance-caption"><span className="online-dot" /> Across {accounts.length} {accounts.length === 1 ? "account" : "accounts"}</div></div><div className="balance-decoration"><span /><span /><span /></div><div className="balance-actions"><Link className="hero-action" to="/transfer"><span><Send size={17} /></span> Send money <ArrowRight size={15} /></Link><Link className="hero-action" to="/loans"><span><Landmark size={17} /></span> Loans & EMI <ArrowRight size={15} /></Link><Link className="hero-action hero-action-light" to="/accounts"><span><CreditCard size={17} /></span> Manage accounts <ArrowRight size={15} /></Link></div></section>
    <div className="metrics-grid"><MetricCard label="Money received" value={formatMoney(income)} note="Includes deposits & disbursements" icon={ArrowDownLeft} tone="green" /><MetricCard label="Money sent" value={formatMoney(expenses)} note="Includes transfers & repayments" icon={ArrowUpRight} tone="orange" /><MetricCard label="Active loan balance" value={formatMoney(loanSummary.totalOutstanding)} note={`${loanSummary.activeCount} active · EMI ${formatMoney(loanSummary.totalMonthlyEMI)}/mo`} icon={Landmark} tone="blue" /></div>
    <div className="content-grid">
      <section className="panel chart-panel"><div className="panel-heading"><div><h2>Cash flow</h2><p>Based on your loaded transaction history</p></div><span className="chart-legend"><i /> Received <i className="legend-out" /> Sent</span></div>
        {chart.length ? <div className="chart-area"><ResponsiveContainer width="100%" height="100%"><AreaChart data={chart} margin={{ top: 12, right: 10, left: -16, bottom: 0 }}><defs><linearGradient id="incomeFill" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#16a779" stopOpacity={0.18} /><stop offset="95%" stopColor="#16a779" stopOpacity={0} /></linearGradient><linearGradient id="outFill" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#f2a35f" stopOpacity={0.18} /><stop offset="95%" stopColor="#f2a35f" stopOpacity={0} /></linearGradient></defs><CartesianGrid strokeDasharray="3 5" vertical={false} stroke="#edf0f5" /><XAxis dataKey="month" axisLine={false} tickLine={false} tick={{ fill: "#8792a5", fontSize: 11 }} /><YAxis axisLine={false} tickLine={false} tick={{ fill: "#8792a5", fontSize: 11 }} tickFormatter={value => value >= 1000 ? `${value / 1000}k` : value} /><Tooltip formatter={value => formatMoney(value)} /><Area type="monotone" dataKey="income" name="Received" stroke="#16a779" strokeWidth={2.4} fill="url(#incomeFill)" /><Area type="monotone" dataKey="outgoing" name="Sent" stroke="#f2a35f" strokeWidth={2.4} fill="url(#outFill)" /></AreaChart></ResponsiveContainer></div> : <div className="chart-empty">Transaction activity will appear here once available.</div>}</section>
      <section className="panel accounts-panel"><div className="panel-heading"><div><h2>Your accounts</h2><p>Accounts linked to your profile</p></div><Link className="text-link" to="/accounts">View all <ChevronRight size={15} /></Link></div>
        {accounts.length ? <div className="mini-accounts">{accounts.slice(0, 3).map(account => <div className="mini-account" key={account._id}><span className="account-symbol"><Building2 size={17} /></span><span className="mini-account-info"><strong>{account.accountNumber || `Account · ${account._id.slice(-4)}`}</strong><small>{account.currency || "INR"} · {account.status}</small></span><b>{formatMoney(account.balance, account.currency)}</b></div>)}</div> : <EmptyState title="Start with an account" detail="Open an account with a ₹5,000 minimum initial deposit." action={<Link className="button button-primary button-small" to="/accounts"><Plus size={15} /> Open an account</Link>} />}</section>
    </div>
    <div className="dashboard-loan-grid">
      <section className="panel dashboard-loan-panel">
        <div className="panel-heading"><div><h2>Active loans & EMI</h2><p>Repayment details and monthly EMI schedule</p></div><Link className="text-link" to="/loans">Manage loans <ChevronRight size={15} /></Link></div>
        {activeLoans.length ? <div>{activeLoans.slice(0, 3).map(loan => <div className="loan-mini-row" key={loan._id}><div><strong>{loan.loanId} · {loan.loanPurpose}</strong><small>EMI {formatMoney(loan.monthlyEMI)}/mo · {loan.interestRate}% p.a.</small></div><div style={{ textAlign: "right" }}><strong>{formatMoney(loan.outstandingAmount)}</strong><small>outstanding</small></div></div>)}</div> : <EmptyState title="No active loans" detail="Apply for a loan in the Loans section when you need financing." action={<Link className="button button-primary button-small" to="/loans"><Landmark size={15} /> Apply for loan</Link>} />}
      </section>
      <section className="panel dashboard-loan-panel">
        <div className="panel-heading"><div><h2>My loan applications & history</h2><p>Status of recent applications</p></div><Link className="text-link" to="/loans">Apply / view all <ChevronRight size={15} /></Link></div>
        {loans.length ? <div>{loans.slice(0, 3).map(loan => <div className="loan-mini-row" key={loan._id}><div><strong>{loan.loanId} · {loan.loanPurpose}</strong><small>Requested {formatMoney(loan.requestedAmount)} · {loan.durationMonths}m</small></div><StatusBadge status={loan.status} /></div>)}</div> : <EmptyState title="No loan applications yet" detail="Submit an application with your desired amount, duration, and purpose." action={<Link className="button button-primary button-small" to="/loans"><Plus size={15} /> New application</Link>} />}
      </section>
    </div>
    <section className="panel table-panel"><div className="panel-heading"><div><h2>Recent activity</h2><p>Your latest deposits, loans, and transfers</p></div><Link className="text-link" to="/transactions">All transactions <ChevronRight size={15} /></Link></div>
      {txError ? <ErrorState message={txError} onRetry={loadTransactions} /> : transactions.length ? <TransactionRows transactions={transactions.slice(0, 5)} /> : <EmptyState title="No activity yet" detail="Your completed transactions will appear here." action={<Link className="button button-primary button-small" to="/transfer"><Send size={15} /> Make a transfer</Link>} />}
    </section>
    <div className="trust-note"><ShieldCheck size={16} /> Your money is protected with secure, server-verified account balances.</div>
  </div>
}

export function AccountsPage() {
  const { accounts, loading, error, refresh } = useAccounts()
  const [revealed, setRevealed] = useState({})
  const [copied, setCopied] = useState("")
  const [creating, setCreating] = useState(false)
  const [actionError, setActionError] = useState("")
  const [actionSuccess, setActionSuccess] = useState("")
  const [creatingAccount, setCreatingAccount] = useState(false)
  const [initialDeposit, setInitialDeposit] = useState("5000")
  const [createPassword, setCreatePassword] = useState("")
  const [closingAccount, setClosingAccount] = useState(null)
  const [closePassword, setClosePassword] = useState("")
  const [closing, setClosing] = useState(false)

  const parsedDeposit = Number(initialDeposit)
  const isValidDeposit = Number.isFinite(parsedDeposit) && parsedDeposit >= 5000

  function openCreateModal() {
    setActionError("")
    setActionSuccess("")
    setInitialDeposit("5000")
    setCreatePassword("")
    setCreatingAccount(true)
  }

  function closeCreateModal() {
    if (creating) return
    setCreatingAccount(false)
    setCreatePassword("")
  }

  async function openAccount(event) {
    event.preventDefault()
    setActionError("")
    if (!Number.isFinite(parsedDeposit) || parsedDeposit < 5000) {
      setActionError("Minimum initial deposit of ₹5,000 is required to open an account.")
      return
    }
    setCreating(true)
    try {
      const { data } = await api.post("/accounts", {
        password: createPassword,
        initialDeposit: parsedDeposit,
        idempotencyKey: `init-dep-${crypto.randomUUID()}`
      })
      setCreatingAccount(false)
      setCreatePassword("")
      setActionSuccess(`Account ${data.account?.accountNumber || ""} opened with simulated initial deposit of ${formatMoney(data.account?.balance ?? parsedDeposit)}.`)
      await refresh()
    } catch (requestError) {
      setActionError(getErrorMessage(requestError))
    } finally {
      setCreating(false)
    }
  }
  async function copy(number) {
    try { await navigator.clipboard.writeText(number); setCopied(number); setTimeout(() => setCopied(""), 1800) } catch { setActionError("Could not copy account number. Please copy it manually.") }
  }
  async function closeAccount() {
    if (!closingAccount) return
    setClosing(true); setActionError("")
    try {
      await api.delete(`/accounts/${closingAccount._id}`, { data: { password: closePassword } })
      setClosingAccount(null)
      setClosePassword("")
      await refresh()
    } catch (requestError) {
      setActionError(getErrorMessage(requestError))
    } finally {
      setClosing(false)
    }
  }
  if (loading) return <Loading />
  if (error) return <ErrorState message={error} onRetry={refresh} />
  return <div className="page-stack"><PageHeading eyebrow="YOUR MONEY" title="My accounts" description="View your balances, open an account with a minimum ₹5,000 initial deposit, and manage your accounts." action={<button className="button button-primary" disabled={creating} onClick={openCreateModal}><Plus size={17} /> Open account</button>} />
    {actionSuccess && <div className="success-banner" role="status"><Check size={17} /><span><strong>{actionSuccess}</strong><small>Demo simulated initial deposit recorded in transaction history.</small></span></div>}
    {actionError && !creatingAccount && !closingAccount && <div className="inline-error">{actionError}</div>}
    {accounts.length ? <div className="account-card-grid">{accounts.map((account, index) => <article className={`account-card account-card-${index % 3}`} key={account._id}><div className="account-card-top"><span className="account-card-icon"><Building2 size={20} /></span><StatusBadge status={account.status} /></div><div className="account-type">BANK ACCOUNT</div><div className="account-number-line"><span>{revealed[account._id] ? account.accountNumber : `•••• •••• ${account.accountNumber?.slice(-4) || "••••"}`}</span><button className="icon-button" aria-label="Reveal account number" onClick={() => setRevealed({ ...revealed, [account._id]: !revealed[account._id] })}>{revealed[account._id] ? <EyeOff size={16} /> : <Eye size={16} />}</button><button className="icon-button" aria-label="Copy account number" onClick={() => copy(account.accountNumber)}>{copied === account.accountNumber ? <Check size={16} /> : <Clipboard size={16} />}</button></div><div className="account-card-balance"><span>Available balance</span><strong>{formatMoney(account.balance, account.currency)}</strong></div><div className="account-card-foot"><span>{account.currency || "INR"} · Opened {formatDate(account.createdAt)}</span><Link to="/transactions">Activity <ArrowRight size={14} /></Link></div><div className="account-card-manage"><span>{account.status === "ACTIVE" && Number(account.balance) !== 0 ? "Transfer remaining funds before closing" : account.status === "ACTIVE" ? "Close this account" : "Closed accounts are retained for your records"}</span><button className="account-close-button" disabled={account.status !== "ACTIVE"} onClick={() => { setActionError(""); setClosePassword(""); setClosingAccount(account) }}>{account.status === "ACTIVE" ? "Close account" : "Closed"}</button></div></article>)}</div> : <div className="panel"><EmptyState title="No accounts yet" detail="Open your first account with a minimum ₹5,000 simulated initial deposit." action={<button className="button button-primary" disabled={creating} onClick={openCreateModal}><Plus size={16} /> Open an account</button>} /></div>}
    <div className="info-strip"><ShieldCheck size={18} /><div><strong>Your account, your control</strong><span>Account numbers are generated securely by the bank. Your balance is calculated from verified ledger entries.</span></div></div>

    <DialogModal open={creatingAccount} onClose={closeCreateModal} titleId="create-account-title" className="close-account-modal" busy={creating}>
      <button type="button" className="modal-close" disabled={creating} onClick={closeCreateModal} aria-label="Cancel">×</button>
      <div className="info-icon"><Building2 size={19} /></div>
      <div className="eyebrow">OPEN ACCOUNT · INITIAL DEPOSIT</div>
      <h2 id="create-account-title">Open account & simulate deposit</h2>
      <p className="modal-subtitle">A minimum initial deposit of ₹5,000 is required. Your opening balance equals your exact deposit.</p>

      <div className="demo-banner" style={{ marginBottom: 14 }}>
        <Info size={16} />
        <div>
          <strong>Demo Simulation Only (Not a Real Payment)</strong>
          This simulates funding your new account without charging a real payment method or adding free bank funds.
        </div>
      </div>

      {actionError && <div className="inline-error" role="alert" style={{ marginBottom: 10 }}>{actionError}</div>}

      <form className="confirm-password-form" onSubmit={openAccount}>
        <label htmlFor="create-account-deposit">Initial deposit amount (₹ · minimum ₹5,000)</label>
        <input
          autoFocus
          id="create-account-deposit"
          name="initialDeposit"
          type="number"
          min="5000"
          step="0.01"
          required
          aria-describedby="deposit-hint"
          value={initialDeposit}
          onChange={event => setInitialDeposit(event.target.value)}
        />
        <small id="deposit-hint" style={{ color: "#7f8b9c", fontSize: 10 }}>
          Enter ₹5,000 or more. Amounts below ₹5,000 will be rejected.
        </small>

        <div className="preset-chips">
          {[5000, 10000, 25000, 50000].map(preset => (
            <button
              key={preset}
              type="button"
              className={`preset-chip ${Number(initialDeposit) === preset ? "active" : ""}`}
              onClick={() => setInitialDeposit(String(preset))}
            >
              {formatMoney(preset)}
            </button>
          ))}
        </div>

        <div className="deposit-summary">
          <div><span>Your simulated deposit</span><strong>{isValidDeposit ? formatMoney(parsedDeposit) : "Enter ≥ ₹5,000"}</strong></div>
          <div><span>Bank bonus / free money</span><strong>₹0.00</strong></div>
          <div><span>Resulting opening balance</span><strong>{isValidDeposit ? formatMoney(parsedDeposit) : "—"}</strong></div>
        </div>

        <label htmlFor="create-account-password" style={{ marginTop: 4 }}>Current password</label>
        <input id="create-account-password" name="password" type="password" autoComplete="current-password" required value={createPassword} onChange={event => setCreatePassword(event.target.value)} />
        <div className="review-actions">
          <button type="button" className="button button-quiet" disabled={creating} onClick={closeCreateModal}>Cancel</button>
          <button type="submit" className="button button-primary" disabled={creating}>{creating ? "Opening account…" : "Confirm deposit & open"}</button>
        </div>
      </form>
    </DialogModal>

    <DialogModal open={Boolean(closingAccount)} onClose={() => { if (!closing) { setClosingAccount(null); setClosePassword("") } }} titleId="close-account-title" className="close-account-modal" busy={closing}>
      <button type="button" className="modal-close" disabled={closing} onClick={() => { setClosingAccount(null); setClosePassword("") }} aria-label="Cancel">×</button>
      <div className="close-account-icon"><Building2 size={19} /></div>
      <div className="eyebrow">ACCOUNT CLOSURE</div>
      <h2 id="close-account-title">Close this account?</h2>
      <p className="modal-subtitle">Account ending in {closingAccount?.accountNumber?.slice(-4)} will be marked closed and can no longer be used for transfers.</p>
      {Number(closingAccount?.balance) !== 0 && <div className="closure-notice closure-warning"><ShieldCheck size={17} /><span>There is still {formatMoney(closingAccount?.balance, closingAccount?.currency)} in this account. Transfer out the remaining balance before it can be closed. Your transaction history will be retained.</span></div>}
      {Number(closingAccount?.balance) === 0 && <div className="closure-notice"><ShieldCheck size={17} /><span>Your transaction history is securely retained for banking records. This action cannot be undone.</span></div>}
      {actionError && <div className="inline-error">{actionError}</div>}
      <form className="confirm-password-form" onSubmit={event => { event.preventDefault(); closeAccount() }}>
        <label htmlFor="close-account-password">Current password</label>
        <input autoFocus id="close-account-password" type="password" autoComplete="current-password" required value={closePassword} onChange={event => setClosePassword(event.target.value)} />
        <div className="review-actions">
          <button type="button" className="button button-quiet" disabled={closing} onClick={() => { setClosingAccount(null); setClosePassword("") }}>Keep account</button>
          <button type="submit" className="button button-danger" disabled={closing}>{closing ? "Closing…" : "Confirm closure"}</button>
        </div>
      </form>
    </DialogModal>
  </div>
}

export function TransactionsPage() {
  const [transactions, setTransactions] = useState([])
  const [pagination, setPagination] = useState(null)
  const [page, setPage] = useState(1)
  const [status, setStatus] = useState("")
  const [type, setType] = useState("")
  const [search, setSearch] = useState("")
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState("")
  const load = useCallback(async () => {
    setLoading(true); setError("")
    try {
      const { data } = await api.get("/transactions", { params: { page, limit: 10, status: status || undefined, type: type || undefined, search: search || undefined } })
      setTransactions(data.transactions || []); setPagination(data.pagination)
    } catch (requestError) { setError(getErrorMessage(requestError)) } finally { setLoading(false) }
  }, [page, status, type, search])
  useEffect(() => { load() }, [load])
  return <div className="page-stack"><PageHeading eyebrow="YOUR ACTIVITY" title="Transactions" description="A complete record of deposits, loan disbursements, loan repayments, and transfers." />
    <section className="panel table-panel"><div className="filter-bar"><div className="search-field"><Activity size={17} /><input placeholder="Search by reference or description" value={search} onChange={event => { setSearch(event.target.value); setPage(1) }} /></div><select className="select-control" aria-label="Filter by transaction type" value={type} onChange={event => { setType(event.target.value); setPage(1) }}><option value="">All types</option><option value="INITIAL_DEPOSIT">Initial Deposit</option><option value="LOAN_DISBURSEMENT">Loan Disbursement</option><option value="LOAN_REPAYMENT">Loan Repayment</option><option value="TRANSFER">Transfer</option><option value="DEPOSIT">Deposit</option><option value="WITHDRAWAL">Withdrawal</option></select><select className="select-control" aria-label="Filter by transaction status" value={status} onChange={event => { setStatus(event.target.value); setPage(1) }}><option value="">All statuses</option><option value="COMPLETED">Completed</option><option value="PENDING">Pending</option><option value="FAILED">Failed</option><option value="REVERSED">Reversed</option></select></div>
      {loading ? <Loading /> : error ? <ErrorState message={error} onRetry={load} /> : transactions.length ? <><TransactionRows transactions={transactions} /><Pagination pagination={pagination} onPage={setPage} /></> : <EmptyState title="No transactions found" detail={search || status || type ? "Try changing your filters." : "Your transaction history will appear here."} />}
    </section>
  </div>
}

export function TransferPage() {
  const { accounts, loading, error, refresh } = useAccounts()
  const [form, setForm] = useState({ fromAccount: "", recipientAccountNumber: "", amount: "", description: "" })
  const [requestError, setRequestError] = useState("")
  const [result, setResult] = useState(null)
  const [submitting, setSubmitting] = useState(false)
  const [reviewing, setReviewing] = useState(false)
  useEffect(() => {
    if (!form.fromAccount && accounts.length) {
      const active = accounts.find(account => account.status === "ACTIVE")
      if (active) setForm(value => ({ ...value, fromAccount: active._id }))
    }
  }, [accounts, form.fromAccount])

  async function submit(event) {
    event.preventDefault(); setRequestError(""); setResult(null)
    const amount = Number(form.amount)
    if (!Number.isFinite(amount) || amount <= 0) { setRequestError("Enter an amount greater than zero."); return }
    if (!/^\d{14}$/.test(form.recipientAccountNumber.trim())) { setRequestError("Enter the 14-digit account number shown by the recipient."); return }
    if (accounts.find(account => account._id === form.fromAccount)?.accountNumber === form.recipientAccountNumber.trim()) { setRequestError("Choose a different recipient account."); return }
    setReviewing(true)
  }

  async function confirmTransfer() {
    setSubmitting(true); setRequestError("")
    try {
      const { data } = await api.post("/transactions", {
        fromAccount: form.fromAccount,
        recipientAccountNumber: form.recipientAccountNumber.trim(),
        amount,
        description: form.description.trim(),
        idempotencyKey: crypto.randomUUID()
      })
      setResult(data)
      setReviewing(false)
      setForm(value => ({ ...value, recipientAccountNumber: "", amount: "", description: "" }))
      await refresh()
    } catch (requestError) { setRequestError(getErrorMessage(requestError)) } finally { setSubmitting(false) }
  }
  if (loading) return <Loading />
  if (error) return <ErrorState message={error} onRetry={refresh} />
  const activeAccounts = accounts.filter(account => account.status === "ACTIVE")
  return <div className="page-stack"><PageHeading eyebrow="MOVE MONEY" title="Transfer money" description="Send money securely using the recipient’s account number." />
    <div className="transfer-layout"><section className="panel transfer-panel"><div className="transfer-heading"><span className="transfer-emblem"><Send size={20} /></span><div><h2>New transfer</h2><p>Transfers are verified and processed by your bank.</p></div></div>
      {result && <div className="success-banner"><Check size={17} /><span><strong>{result.message || "Transfer complete"}</strong>{result.transaction?.idempotencyKey && <small>Reference {result.transaction.idempotencyKey}</small>}</span><StatusBadge status={result.transaction?.status} /></div>}
      {requestError && <div className="inline-error">{requestError}</div>}
      {!activeAccounts.length ? <EmptyState title="An active account is required" detail="Open an account or contact support to make a transfer." action={<Link className="button button-primary button-small" to="/accounts">Manage accounts</Link>} /> : reviewing ? <div className="transfer-review">
        <div className="review-title"><span className="review-check"><Check size={17} /></span><div><h3>Review your transfer</h3><p>Please verify the details before sending.</p></div></div>
        <div className="review-amount">{formatMoney(form.amount)}</div>
        <div className="review-rows"><div><span>From</span><strong>{accounts.find(account => account._id === form.fromAccount)?.accountNumber || "Selected account"}</strong></div><div><span>Recipient account</span><strong>{form.recipientAccountNumber}</strong></div><div><span>Description</span><strong>{form.description || "Not provided"}</strong></div></div>
        <div className="transfer-security"><ShieldCheck size={17} /><span>Your bank will verify ownership, account status and available funds before processing.</span></div>
        <div className="review-actions"><button type="button" className="button button-quiet" onClick={() => setReviewing(false)}>Edit details</button><button type="button" className="button button-primary" disabled={submitting} onClick={confirmTransfer}>{submitting ? "Processing securely…" : "Confirm and send"} <ArrowRight size={16} /></button></div>
      </div> : <form className="transfer-form" onSubmit={submit}>
        <label>From account<select required value={form.fromAccount} onChange={event => setForm({ ...form, fromAccount: event.target.value })}><option value="">Choose an account</option>{activeAccounts.map(account => <option value={account._id} key={account._id}>{account.accountNumber} · {formatMoney(account.balance, account.currency)}</option>)}</select></label>
        <label>Recipient account number<div className="input-wrap"><CreditCard size={17} /><input required inputMode="numeric" maxLength={14} placeholder="Enter 14-digit account number" value={form.recipientAccountNumber} onChange={event => setForm({ ...form, recipientAccountNumber: event.target.value.replace(/\D/g, "") })} /></div><small>Double-check the recipient’s details before continuing.</small></label>
        <label>Amount<div className="amount-field"><span>₹</span><input required type="number" min="0.01" step="0.01" placeholder="0.00" value={form.amount} onChange={event => setForm({ ...form, amount: event.target.value })} /></div></label>
        <label>Description <span className="optional-label">OPTIONAL</span><div className="input-wrap"><input maxLength={160} placeholder="What is this transfer for?" value={form.description} onChange={event => setForm({ ...form, description: event.target.value })} /></div></label>
        <div className="transfer-security"><ShieldCheck size={17} /><span>Balance validation and transfer processing happen securely on the bank’s server.</span></div>
        <button className="button button-primary transfer-submit" disabled={submitting}>{submitting ? "Processing securely…" : "Review and send"} <ArrowRight size={17} /></button>
      </form>}
    </section><aside className="transfer-aside"><div className="panel transfer-info"><div className="info-icon"><ShieldCheck size={20} /></div><h3>Server-side verification</h3><p>Your transfer is processed using your bank’s existing ledger system. We never store or change balances in your browser.</p><div className="transfer-steps"><span><i>1</i> Verify recipient number</span><span><i>2</i> Confirm amount</span><span><i>3</i> Bank processes securely</span></div></div></aside></div>
  </div>
}

export function ProfilePage() {
  const { user, refreshUser, logout } = useAuth()
  const [name, setName] = useState(user?.name || "")
  const [message, setMessage] = useState("")
  const [error, setError] = useState("")
  const [saving, setSaving] = useState(false)
  async function save(event) {
    event.preventDefault(); setError(""); setMessage(""); setSaving(true)
    try { await api.patch("/auth/profile", { name }); await refreshUser(); setMessage("Your profile has been updated.") } catch (requestError) { setError(getErrorMessage(requestError)) } finally { setSaving(false) }
  }
  return <div className="page-stack"><PageHeading eyebrow="ACCOUNT SETTINGS" title="Profile & settings" description="Manage your personal information and account security." />
    <div className="profile-grid"><section className="panel profile-panel"><div className="profile-title"><span className="large-avatar">{user?.name?.slice(0, 1)?.toUpperCase()}</span><div><h2>Personal details</h2><p>Update the name associated with your profile.</p></div></div>
      {message && <div className="success-banner"><Check size={17} />{message}</div>}{error && <div className="inline-error">{error}</div>}
      <form className="profile-form" onSubmit={save}><label>Full name<input required maxLength={100} value={name} onChange={event => setName(event.target.value)} /></label><label>Email address<input readOnly value={user?.email || ""} /><small>Email changes are not currently supported by the bank.</small></label><button className="button button-primary" disabled={saving}>{saving ? "Saving…" : "Save changes"}</button></form>
    </section><aside className="panel security-panel"><div className="security-icon"><ShieldCheck size={19} /></div><h3>Account security</h3><p>Your session uses your bank’s secure, http cookie-based sign-in.</p><div className="security-detail"><span>Account created</span><strong>{formatDate(user?.createdAt)}</strong></div><div className="security-detail"><span>Access level</span><strong>{user?.systemUser ? "Administrator" : "Customer"}</strong></div><button className="button button-quiet signout-button" onClick={logout}>Sign out of Moneta <ArrowRight size={16} /></button></aside></div>
  </div>
}
