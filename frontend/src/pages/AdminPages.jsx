import { useCallback, useEffect, useState } from "react"
import { Link } from "react-router-dom"
import { Activity, ArrowRight, ArrowUpRight, BadgeIndianRupee, Building2, CalendarDays, CheckCircle2, CircleDollarSign, Clock, CreditCard, Landmark, Search, Users, XCircle } from "lucide-react"
import { Bar, BarChart, CartesianGrid, Cell, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts"
import api, { getErrorMessage } from "../api/client"
import { EmptyState, ErrorState, formatDate, formatMoney, Loading, MetricCard, PageHeading, Pagination, StatusBadge, TransactionTypeBadge } from "../components/ui"

const chartColors = ["#1c315b", "#1ba77a", "#efa15c", "#a7b1c2"]

export function AdminOverview() {
  const [overview, setOverview] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState("")
  const load = useCallback(async () => {
    setLoading(true); setError("")
    try { const { data } = await api.get("/admin/overview"); setOverview(data) } catch (requestError) { setError(getErrorMessage(requestError)) } finally { setLoading(false) }
  }, [])
  useEffect(() => { load() }, [load])
  if (loading) return <Loading label="Loading live banking data" />
  if (error) return <ErrorState message={error} onRetry={load} />
  const stats = overview.stats
  const loanStats = overview.loanStats || {
    totalApplications: 0,
    pendingApplications: 0,
    approvedLoans: 0,
    rejectedLoans: 0,
    activeLoans: 0,
    totalDisbursedAmount: 0
  }
  return <div className="page-stack admin-page"><PageHeading eyebrow="SYSTEM MONITORING" title="Admin overview" description="A live view of customers, accounts, loans and transaction activity." action={<span className="date-pill"><span className="online-dot" /> Live data</span>} />
    <div className="metrics-grid admin-metrics"><MetricCard label="Registered customers" value={stats.customers.toLocaleString("en-IN")} note="Excludes system accounts" icon={Users} /><MetricCard label="Total accounts" value={stats.accounts.toLocaleString("en-IN")} note="All account statuses" icon={CreditCard} tone="green" /><MetricCard label="Transactions" value={stats.transactions.toLocaleString("en-IN")} note="All recorded statuses" icon={Activity} tone="blue" /><MetricCard label="Processed volume" value={formatMoney(stats.volume)} note="Completed transactions" icon={CircleDollarSign} tone="orange" /></div>
    <section className="panel" style={{ padding: 18 }}>
      <div className="panel-heading" style={{ marginBottom: 14 }}><div><h2>Loan portfolio overview</h2><p>Applications, approvals, active loans, and disbursements</p></div><Link className="text-link" to="/admin/loans">Manage loans <ArrowRight size={14} /></Link></div>
      <div className="admin-metrics-6">
        <MetricCard label="Total loan applications" value={loanStats.totalApplications.toLocaleString("en-IN")} icon={Landmark} tone="blue" />
        <MetricCard label="Pending applications" value={loanStats.pendingApplications.toLocaleString("en-IN")} icon={Clock} tone="orange" />
        <MetricCard label="Approved loans" value={loanStats.approvedLoans.toLocaleString("en-IN")} icon={CheckCircle2} tone="green" />
        <MetricCard label="Rejected loans" value={loanStats.rejectedLoans.toLocaleString("en-IN")} icon={XCircle} tone="orange" />
        <MetricCard label="Active loans" value={loanStats.activeLoans.toLocaleString("en-IN")} icon={Landmark} tone="blue" />
        <MetricCard label="Total disbursed" value={formatMoney(loanStats.totalDisbursedAmount)} icon={BadgeIndianRupee} tone="green" />
      </div>
    </section>
    <div className="content-grid admin-chart-grid"><section className="panel chart-panel"><div className="panel-heading"><div><h2>Transaction volume</h2><p>Completed transactions · last 6 months</p></div></div>{overview.monthlyTrends.length ? <div className="chart-area admin-volume-chart"><ResponsiveContainer width="100%" height="100%"><BarChart data={overview.monthlyTrends} margin={{ top: 12, right: 12, left: -14, bottom: 0 }}><CartesianGrid strokeDasharray="3 5" vertical={false} stroke="#edf0f5" /><XAxis dataKey="_id" axisLine={false} tickLine={false} tick={{ fill: "#8792a5", fontSize: 11 }} /><YAxis axisLine={false} tickLine={false} tick={{ fill: "#8792a5", fontSize: 11 }} tickFormatter={value => value >= 1000 ? `${value / 1000}k` : value} /><Tooltip formatter={value => formatMoney(value)} /><Bar dataKey="volume" name="Volume" fill="#203c6f" radius={[6, 6, 0, 0]} /></BarChart></ResponsiveContainer></div> : <div className="chart-empty">No completed transactions are available for this period.</div>}</section>
      <section className="panel status-panel"><div className="panel-heading"><div><h2>Account status</h2><p>Distribution across all accounts</p></div></div>{stats.accountStatuses.length ? <><div className="status-chart"><ResponsiveContainer width="100%" height="100%"><PieChart><Pie data={stats.accountStatuses} dataKey="count" nameKey="status" innerRadius={58} outerRadius={82} paddingAngle={4}>{stats.accountStatuses.map((entry, index) => <Cell key={entry.status} fill={chartColors[index % chartColors.length]} />)}</Pie><Tooltip /></PieChart></ResponsiveContainer><div className="status-chart-center"><strong>{stats.accountStatuses.reduce((sum, item) => sum + item.count, 0)}</strong><span>Accounts</span></div></div><div className="status-legend">{stats.accountStatuses.map((entry, index) => <div key={entry.status}><span><i style={{ background: chartColors[index % chartColors.length] }} />{entry.status}</span><strong>{entry.count}</strong></div>)}</div></> : <div className="chart-empty">No account records are available.</div>}</section>
    </div>
    <section className="panel table-panel"><div className="panel-heading"><div><h2>Recent transactions</h2><p>Latest activity across the system · account numbers masked</p></div></div>{overview.recentTransactions.length ? <div className="table-wrap"><table><thead><tr><th>Reference</th><th>Type</th><th>From account</th><th>To account</th><th>Date</th><th>Status</th><th className="align-right">Amount</th></tr></thead><tbody>{overview.recentTransactions.map(tx => <tr key={tx._id}><td className="reference">{tx.idempotencyKey?.slice(0, 16) || tx._id.slice(-10)}</td><td><TransactionTypeBadge type={tx.type} isSimulated={tx.isSimulated} /></td><td>{tx.fromAccount?.accountNumber || (tx.type === "INITIAL_DEPOSIT" ? "Simulated Deposit" : tx.type === "LOAN_DISBURSEMENT" ? "Moneta Bank" : "—")}</td><td>{tx.toAccount?.accountNumber || (tx.type === "LOAN_REPAYMENT" ? "Moneta Bank" : "—")}</td><td>{formatDate(tx.createdAt)}</td><td><StatusBadge status={tx.status} /></td><td className="align-right amount">{formatMoney(tx.amount)}</td></tr>)}</tbody></table></div> : <EmptyState title="No transactions" detail="Recorded transactions will appear here." />}</section>
    <div className="admin-security-note"><span><Building2 size={16} /></span> Administrative data access is enforced by the backend system-user authorization middleware.</div>
  </div>
}

export function AdminCustomers() {
  const [customers, setCustomers] = useState([])
  const [pagination, setPagination] = useState(null)
  const [page, setPage] = useState(1)
  const [search, setSearch] = useState("")
  const [selected, setSelected] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState("")
  const load = useCallback(async () => {
    setLoading(true); setError("")
    try { const { data } = await api.get("/admin/customers", { params: { page, limit: 15, search: search || undefined } }); setCustomers(data.customers); setPagination(data.pagination) } catch (requestError) { setError(getErrorMessage(requestError)) } finally { setLoading(false) }
  }, [page, search])
  useEffect(() => { load() }, [load])
  async function showDetails(customer) {
    setSelected({ loading: true })
    try { const { data } = await api.get(`/admin/customers/${customer._id}`); setSelected(data) } catch (requestError) { setSelected({ error: getErrorMessage(requestError) }) }
  }
  return <div className="page-stack admin-page"><PageHeading eyebrow="CUSTOMER DIRECTORY" title="Customers" description="Search customers and review their account portfolio." action={<span className="record-count"><Users size={16} /> {pagination?.total ?? "—"} customers</span>} />
    <section className="panel table-panel"><div className="filter-bar"><div className="search-field"><Search size={17} /><input placeholder="Search name or email" value={search} onChange={event => { setSearch(event.target.value); setPage(1) }} /></div></div>
      {loading ? <Loading /> : error ? <ErrorState message={error} onRetry={load} /> : customers.length ? <><div className="table-wrap"><table><thead><tr><th>Customer</th><th>Email address</th><th>Accounts</th><th>Active</th><th>Registered</th><th></th></tr></thead><tbody>{customers.map(customer => <tr key={customer._id} className="clickable-row" onClick={() => showDetails(customer)}><td><div className="customer-cell"><span className="table-avatar">{customer.name?.slice(0, 1)?.toUpperCase()}</span><strong>{customer.name}</strong></div></td><td>{customer.email}</td><td>{customer.accounts.total}</td><td>{customer.accounts.statuses.ACTIVE || 0}</td><td>{formatDate(customer.createdAt)}</td><td><button className="table-action" onClick={event => { event.stopPropagation(); showDetails(customer) }}>Details <ArrowUpRight size={14} /></button></td></tr>)}</tbody></table></div><Pagination pagination={pagination} onPage={setPage} /></> : <EmptyState title="No customers found" detail="Try another name or email address." />}
    </section>
    {selected && <div className="modal-backdrop" onClick={() => setSelected(null)}><section className="detail-modal" onClick={event => event.stopPropagation()}><button className="modal-close" onClick={() => setSelected(null)}>×</button>{selected.loading ? <Loading /> : selected.error ? <ErrorState message={selected.error} /> : <><div className="eyebrow">CUSTOMER DETAILS</div><h2>{selected.customer.name}</h2><p className="modal-subtitle">{selected.customer.email} · Joined {formatDate(selected.customer.createdAt)}</p><h3>Accounts ({selected.accounts.length})</h3>{selected.accounts.length ? <div className="modal-account-list">{selected.accounts.map(account => <div key={account._id}><span><strong>•••• {account.accountNumber?.slice(-4)}</strong><small>{account.currency} · opened {formatDate(account.createdAt)}</small></span><span className="modal-account-right"><StatusBadge status={account.status} /><b>{formatMoney(account.balance, account.currency)}</b></span></div>)}</div> : <p>This customer has no accounts.</p>}</>}</section></div>}
  </div>
}

export function AdminAccounts() {
  const [accounts, setAccounts] = useState([])
  const [pagination, setPagination] = useState(null)
  const [page, setPage] = useState(1)
  const [search, setSearch] = useState("")
  const [status, setStatus] = useState("")
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState("")
  const load = useCallback(async () => {
    setLoading(true); setError("")
    try { const { data } = await api.get("/admin/accounts", { params: { page, limit: 15, search: search || undefined, status: status || undefined } }); setAccounts(data.accounts); setPagination(data.pagination) } catch (requestError) { setError(getErrorMessage(requestError)) } finally { setLoading(false) }
  }, [page, search, status])
  useEffect(() => { load() }, [load])
  return <div className="page-stack admin-page"><PageHeading eyebrow="ACCOUNT OVERSIGHT" title="Accounts" description="Review account status, balances and associated customer details." action={<span className="record-count"><CreditCard size={16} /> {pagination?.total ?? "—"} accounts</span>} />
    <section className="panel table-panel"><div className="filter-bar"><div className="search-field"><Search size={17} /><input placeholder="Account number, customer or email" value={search} onChange={event => { setSearch(event.target.value); setPage(1) }} /></div><select className="select-control" value={status} onChange={event => { setStatus(event.target.value); setPage(1) }}><option value="">All statuses</option><option value="ACTIVE">Active</option><option value="FROZEN">Frozen</option><option value="CLOSED">Closed</option></select></div>
      {loading ? <Loading /> : error ? <ErrorState message={error} onRetry={load} /> : accounts.length ? <><div className="table-wrap"><table><thead><tr><th>Account</th><th>Customer</th><th>Currency</th><th>Status</th><th>Opened</th><th className="align-right">Balance</th></tr></thead><tbody>{accounts.map(account => <tr key={account._id}><td><span className="reference">{account.accountNumber}</span></td><td><div className="customer-cell"><span className="table-avatar">{account.user?.name?.slice(0, 1)?.toUpperCase() || "?"}</span><span><strong>{account.user?.name || "Unknown customer"}</strong><small>{account.user?.email}</small></span></div></td><td>{account.currency}</td><td><StatusBadge status={account.status} /></td><td>{formatDate(account.createdAt)}</td><td className="align-right amount">{formatMoney(account.balance, account.currency)}</td></tr>)}</tbody></table></div><Pagination pagination={pagination} onPage={setPage} /></> : <EmptyState title="No accounts found" detail="Try changing your search or status filter." />}
    </section><div className="admin-security-note"><span><ShieldCheckIcon /></span> Management is read-only. Account status changes are not supported by the backend.</div>
  </div>
}

function ShieldCheckIcon() { return <Building2 size={16} /> }

export function AdminTransactions() {
  const [transactions, setTransactions] = useState([])
  const [pagination, setPagination] = useState(null)
  const [page, setPage] = useState(1)
  const [search, setSearch] = useState("")
  const [status, setStatus] = useState("")
  const [type, setType] = useState("")
  const [startDate, setStartDate] = useState("")
  const [endDate, setEndDate] = useState("")
  const [selected, setSelected] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState("")
  const load = useCallback(async () => {
    setLoading(true); setError("")
    try { const { data } = await api.get("/admin/transactions", { params: { page, limit: 15, search: search || undefined, status: status || undefined, type: type || undefined, startDate: startDate || undefined, endDate: endDate || undefined } }); setTransactions(data.transactions); setPagination(data.pagination) } catch (requestError) { setError(getErrorMessage(requestError)) } finally { setLoading(false) }
  }, [page, search, status, type, startDate, endDate])
  useEffect(() => { load() }, [load])
  return <div className="page-stack admin-page"><PageHeading eyebrow="TRANSACTION CONTROL" title="Transactions" description="Monitor deposits, loan disbursements, repayments, and transfers across the system." action={<span className="record-count"><Activity size={16} /> {pagination?.total ?? "—"} records</span>} />
    <section className="panel table-panel"><div className="admin-filter-bar"><div className="search-field"><Search size={17} /><input placeholder="Search transaction reference" value={search} onChange={event => { setSearch(event.target.value); setPage(1) }} /></div><select className="select-control" aria-label="Filter by transaction type" value={type} onChange={event => { setType(event.target.value); setPage(1) }}><option value="">All types</option><option value="INITIAL_DEPOSIT">Initial Deposit</option><option value="LOAN_DISBURSEMENT">Loan Disbursement</option><option value="LOAN_REPAYMENT">Loan Repayment</option><option value="TRANSFER">Transfer</option></select><select className="select-control" aria-label="Filter by transaction status" value={status} onChange={event => { setStatus(event.target.value); setPage(1) }}><option value="">All statuses</option><option value="COMPLETED">Completed</option><option value="PENDING">Pending</option><option value="FAILED">Failed</option><option value="REVERSED">Reversed</option></select><label className="date-filter"><CalendarDays size={15} /><input aria-label="Start date" type="date" value={startDate} onChange={event => { setStartDate(event.target.value); setPage(1) }} /></label><label className="date-filter"><CalendarDays size={15} /><input aria-label="End date" type="date" value={endDate} onChange={event => { setEndDate(event.target.value); setPage(1) }} /></label></div>
      {loading ? <Loading /> : error ? <ErrorState message={error} onRetry={load} /> : transactions.length ? <><div className="table-wrap"><table><thead><tr><th>Reference</th><th>Type</th><th>From</th><th>To</th><th>Date</th><th>Status</th><th className="align-right">Amount</th></tr></thead><tbody>{transactions.map(tx => <tr key={tx._id} className="clickable-row" onClick={() => setSelected(tx)}><td><span className="reference">{tx.idempotencyKey?.slice(0, 18) || tx._id.slice(-10)}</span></td><td><TransactionTypeBadge type={tx.type} isSimulated={tx.isSimulated} /></td><td><div className="masked-account">{tx.fromAccount?.accountNumber || (tx.type === "INITIAL_DEPOSIT" ? "Simulated Deposit" : tx.type === "LOAN_DISBURSEMENT" ? "Moneta Bank" : "—")}<small>{tx.fromAccount?.user?.name || (tx.type === "INITIAL_DEPOSIT" ? "Customer Demo" : tx.type === "LOAN_DISBURSEMENT" ? "Loan Pool" : "Unknown")}</small></div></td><td><div className="masked-account">{tx.toAccount?.accountNumber || (tx.type === "LOAN_REPAYMENT" ? "Moneta Bank" : "—")}<small>{tx.toAccount?.user?.name || (tx.type === "LOAN_REPAYMENT" ? "Loan Repayment" : "Unknown")}</small></div></td><td>{formatDate(tx.createdAt)}</td><td><StatusBadge status={tx.status} /></td><td className="align-right amount">{formatMoney(tx.amount)}</td></tr>)}</tbody></table></div><Pagination pagination={pagination} onPage={setPage} /></> : <EmptyState title="No transactions found" detail="Try changing your date range, status or search." />}
    </section>
    {selected && <div className="modal-backdrop" onClick={() => setSelected(null)}><section className="detail-modal transaction-detail-modal" onClick={event => event.stopPropagation()}><button className="modal-close" onClick={() => setSelected(null)}>×</button><div className="eyebrow">TRANSACTION DETAILS</div><h2>{formatMoney(selected.amount)}</h2><p className="modal-subtitle">{selected.description || "Account transaction"}</p><div className="detail-rows"><div><span>Type</span><TransactionTypeBadge type={selected.type} isSimulated={selected.isSimulated} /></div><div><span>Status</span><StatusBadge status={selected.status} /></div><div><span>Reference</span><strong>{selected.idempotencyKey || selected._id}</strong></div><div><span>From</span><strong>{selected.fromAccount?.accountNumber ? `${selected.fromAccount.accountNumber} · ${selected.fromAccount?.user?.name}` : selected.type === "INITIAL_DEPOSIT" ? "Simulated Initial Deposit" : "Moneta Bank"}</strong></div><div><span>To</span><strong>{selected.toAccount?.accountNumber ? `${selected.toAccount.accountNumber} · ${selected.toAccount?.user?.name}` : "Moneta Bank"}</strong></div><div><span>Created</span><strong>{formatDate(selected.createdAt, { hour: "2-digit", minute: "2-digit" })}</strong></div></div><p className="read-only-note">Completed transactions cannot be edited or reversed from this interface.</p></section></div>}
  </div>
}
