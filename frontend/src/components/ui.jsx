import { ArrowDownLeft, ArrowUpRight, ChevronLeft, ChevronRight, CircleAlert, LoaderCircle } from "lucide-react"

export function Loading({ label = "Loading your information" }) {
  return <div className="state-panel loading-panel"><LoaderCircle className="spin" size={24} /><span>{label}</span></div>
}

export function ErrorState({ message, onRetry }) {
  return <div className="state-panel state-error"><CircleAlert size={21} /><span>{message}</span>{onRetry && <button className="button button-small" onClick={onRetry}>Try again</button>}</div>
}

export function EmptyState({ title, detail, action }) {
  return <div className="empty-state"><div className="empty-icon">✦</div><h3>{title}</h3><p>{detail}</p>{action}</div>
}

export function PageHeading({ eyebrow, title, description, action }) {
  return <div className="page-heading"><div><div className="eyebrow">{eyebrow}</div><h1>{title}</h1>{description && <p>{description}</p>}</div>{action}</div>
}

export function StatusBadge({ status }) {
  const normalized = String(status || "unknown").toLowerCase()
  return <span className={`badge badge-${normalized}`}>{status || "Unknown"}</span>
}

export function TransactionIcon({ direction }) {
  return <span className={`transaction-icon ${direction === "CREDIT" ? "transaction-credit" : "transaction-debit"}`}>
    {direction === "CREDIT" ? <ArrowDownLeft size={17} /> : <ArrowUpRight size={17} />}
  </span>
}

export function Pagination({ pagination, onPage }) {
  if (!pagination || pagination.pages <= 1) return null
  return <div className="pagination"><span>Page {pagination.page} of {pagination.pages} · {pagination.total} records</span><div>
    <button className="icon-button" aria-label="Previous page" disabled={pagination.page <= 1} onClick={() => onPage(pagination.page - 1)}><ChevronLeft size={18} /></button>
    <button className="icon-button" aria-label="Next page" disabled={pagination.page >= pagination.pages} onClick={() => onPage(pagination.page + 1)}><ChevronRight size={18} /></button>
  </div></div>
}

export function MetricCard({ label, value, note, icon: Icon, tone = "blue" }) {
  return <article className="metric-card"><div className={`metric-icon metric-${tone}`}><Icon size={19} /></div><span>{label}</span><strong>{value}</strong>{note && <small>{note}</small>}</article>
}

export function formatMoney(value, currency = "INR") {
  return new Intl.NumberFormat("en-IN", { style: "currency", currency, maximumFractionDigits: 2 }).format(Number(value) || 0)
}

export function formatDate(value, options = {}) {
  if (!value) return "—"
  return new Intl.DateTimeFormat("en-IN", { day: "2-digit", month: "short", year: "numeric", ...options }).format(new Date(value))
}
