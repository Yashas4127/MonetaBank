import { useState } from "react"
import { NavLink, Outlet, useLocation, useNavigate } from "react-router-dom"
import { Activity, ArrowLeftRight, ArrowRight, Bell, Building2, ChevronDown, CircleHelp, CreditCard, Landmark, LayoutDashboard, LogOut, Menu, Search, Settings, ShieldCheck, Users, X } from "lucide-react"
import { useAuth } from "../context/AuthContext"

const customerLinks = [
  { to: "/dashboard", label: "Overview", icon: LayoutDashboard },
  { to: "/accounts", label: "My accounts", icon: CreditCard },
  { to: "/loans", label: "Loans & EMI", icon: Landmark },
  { to: "/transactions", label: "Transactions", icon: Activity },
  { to: "/transfer", label: "Transfer money", icon: ArrowLeftRight },
  { to: "/profile", label: "Profile & settings", icon: Settings }
]
const adminLinks = [
  { to: "/admin", label: "Overview", icon: LayoutDashboard, end: true },
  { to: "/admin/customers", label: "Customers", icon: Users },
  { to: "/admin/accounts", label: "Accounts", icon: CreditCard },
  { to: "/admin/loans", label: "Loan management", icon: Landmark },
  { to: "/admin/transactions", label: "Transactions", icon: Activity }
]

export default function Shell({ admin = false }) {
  const { user, logout } = useAuth()
  const [mobileOpen, setMobileOpen] = useState(false)
  const navigate = useNavigate()
  const location = useLocation()
  const links = admin ? adminLinks : customerLinks
  const active = links.find(link => location.pathname === link.to || (!link.end && location.pathname.startsWith(`${link.to}/`)))

  async function handleLogout() {
    await logout()
    navigate("/login")
  }

  return <div className={`app-shell ${admin ? "admin-shell" : ""}`}>
    {mobileOpen && <button className="mobile-overlay" onClick={() => setMobileOpen(false)} aria-label="Close navigation" />}
    <aside className={`sidebar ${mobileOpen ? "sidebar-open" : ""}`}>
      <div className="brand"><span className="brand-mark"><Building2 size={19} /></span><span>moneta<span className="brand-dot">.</span><small>{admin ? "ADMIN CONSOLE" : "PRIVATE BANKING"}</small></span><button className="icon-button mobile-close" onClick={() => setMobileOpen(false)} aria-label="Close menu"><X size={18} /></button></div>
      <div className="side-label">{admin ? "ADMINISTRATION" : "YOUR BANKING"}</div>
      <nav className="side-nav">{links.map(({ to, label, icon: Icon, end }) => <NavLink key={to} to={to} end={end} onClick={() => setMobileOpen(false)} className={({ isActive }) => `nav-link ${isActive ? "nav-active" : ""}`}><Icon size={18} /><span>{label}</span>{label === "Transfer money" && <ArrowRight className="nav-trailing" size={15} />}</NavLink>)}</nav>
      <div className="sidebar-bottom">
        <div className="help-card"><span className="help-icon"><CircleHelp size={17} /></span><strong>Need a hand?</strong><p>Our support team is here for you.</p><a href="mailto:support@moneta.example">Get support <ArrowRight size={14} /></a></div>
        {!admin && user?.systemUser && <NavLink to="/admin" className="admin-switch"><ShieldCheck size={16} /> Admin console</NavLink>}
        {admin && <NavLink to="/dashboard" className="admin-switch"><ArrowLeftRight size={16} /> Customer banking</NavLink>}
        <button className="profile-menu" onClick={handleLogout}><span className="avatar">{user?.name?.slice(0, 1)?.toUpperCase() || "M"}</span><span className="profile-name">{user?.name || "Account"}<small>{user?.email}</small></span><LogOut size={16} className="profile-exit" /></button>
      </div>
    </aside>
    <div className="main-area">
      <header className="topbar"><button className="icon-button menu-toggle" onClick={() => setMobileOpen(true)} aria-label="Open navigation"><Menu size={20} /></button><div className="breadcrumb">{admin ? "Admin console" : "Personal banking"} <span>/</span> <strong>{active?.label || "Overview"}</strong></div><div className="topbar-right"><div className="secure-tag"><span /> Signed-in session</div><button className="icon-button" aria-label="Search"><Search size={18} /></button><button className="icon-button notification-button" aria-label="Notifications"><Bell size={18} /><i /></button><div className="topbar-avatar">{user?.name?.slice(0, 1)?.toUpperCase() || "M"}<ChevronDown size={13} /></div></div></header>
      <main className="main-content"><Outlet /></main>
      <footer className="page-footer"><span>© {new Date().getFullYear()} Moneta Financial</span><span>Protected with bank-grade security <ShieldCheck size={14} /></span></footer>
    </div>
  </div>
}
