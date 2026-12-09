import { lazy, Suspense } from "react"
import { Navigate, Route, Routes, useLocation } from "react-router-dom"
import { useAuth } from "./context/AuthContext"
import Shell from "./components/Shell"
import { Loading } from "./components/ui"

const AuthPage = lazy(() => import("./pages/AuthPage"))
const Dashboard = lazy(() => import("./pages/CustomerPages").then(module => ({ default: module.Dashboard })))
const AccountsPage = lazy(() => import("./pages/CustomerPages").then(module => ({ default: module.AccountsPage })))
const LoansPage = lazy(() => import("./pages/LoansPage").then(module => ({ default: module.LoansPage })))
const TransactionsPage = lazy(() => import("./pages/CustomerPages").then(module => ({ default: module.TransactionsPage })))
const TransferPage = lazy(() => import("./pages/CustomerPages").then(module => ({ default: module.TransferPage })))
const ProfilePage = lazy(() => import("./pages/CustomerPages").then(module => ({ default: module.ProfilePage })))
const AdminOverview = lazy(() => import("./pages/AdminPages").then(module => ({ default: module.AdminOverview })))
const AdminCustomers = lazy(() => import("./pages/AdminPages").then(module => ({ default: module.AdminCustomers })))
const AdminAccounts = lazy(() => import("./pages/AdminPages").then(module => ({ default: module.AdminAccounts })))
const AdminLoans = lazy(() => import("./pages/AdminLoans").then(module => ({ default: module.AdminLoans })))
const AdminTransactions = lazy(() => import("./pages/AdminPages").then(module => ({ default: module.AdminTransactions })))

function Protected({ children, admin = false }) {
  const { user, loading } = useAuth()
  const location = useLocation()
  if (loading) return <Loading label="Connecting to your bank" />
  if (!user) return <Navigate to="/login" replace state={{ from: location }} />
  if (admin && !user.systemUser) return <Navigate to="/dashboard" replace />
  return children
}

function CustomerLayout() {
  return <Protected><Shell /></Protected>
}

function AdminLayout() {
  return <Protected admin><Shell admin /></Protected>
}

function HomeRedirect() {
  const { user, loading } = useAuth()
  if (loading) return <Loading label="Connecting to your bank" />
  return <Navigate to={user ? user.systemUser ? "/admin" : "/dashboard" : "/login"} replace />
}

export default function App() {
  return <Suspense fallback={<Loading label="Opening your banking space" />}><Routes>
    <Route path="/" element={<HomeRedirect />} />
    <Route path="/login" element={<AuthPage />} />
    <Route path="/register" element={<AuthPage register />} />
    <Route element={<CustomerLayout />}>
      <Route path="/dashboard" element={<Dashboard />} />
      <Route path="/accounts" element={<AccountsPage />} />
      <Route path="/loans" element={<LoansPage />} />
      <Route path="/transactions" element={<TransactionsPage />} />
      <Route path="/transfer" element={<TransferPage />} />
      <Route path="/profile" element={<ProfilePage />} />
    </Route>
    <Route path="/admin" element={<AdminLayout />}>
      <Route index element={<AdminOverview />} />
      <Route path="customers" element={<AdminCustomers />} />
      <Route path="accounts" element={<AdminAccounts />} />
      <Route path="loans" element={<AdminLoans />} />
      <Route path="transactions" element={<AdminTransactions />} />
    </Route>
    <Route path="*" element={<HomeRedirect />} />
  </Routes></Suspense>
}
