import { useState } from "react"
import { Link, Navigate, useLocation, useNavigate } from "react-router-dom"
import { Activity, ArrowRight, Building2, Check, Eye, EyeOff, LockKeyhole, ShieldCheck, Sparkles } from "lucide-react"
import { useAuth } from "../context/AuthContext"
import { getErrorMessage } from "../api/client"

export default function AuthPage({ register = false }) {
  const { user, login, register: createAccount } = useAuth()
  const [form, setForm] = useState({ name: "", email: "", password: "", confirmPassword: "" })
  const [showPassword, setShowPassword] = useState(false)
  const [showConfirmPassword, setShowConfirmPassword] = useState(false)
  const [error, setError] = useState("")
  const [busy, setBusy] = useState(false)
  const navigate = useNavigate()
  const location = useLocation()

  if (user) return <Navigate to={user.systemUser ? "/admin" : "/dashboard"} replace />

  async function submit(event) {
    event.preventDefault()
    setError("")
    if (register && form.password !== form.confirmPassword) {
      setError("Your passwords do not match. Please check and try again.")
      return
    }
    setBusy(true)
    try {
      const { confirmPassword, ...registrationDetails } = form
      const nextUser = register ? await createAccount(registrationDetails) : await login({ email: form.email, password: form.password })
      navigate(location.state?.from?.pathname || (nextUser.systemUser ? "/admin" : "/dashboard"), { replace: true })
    } catch (requestError) {
      setError(getErrorMessage(requestError))
    } finally {
      setBusy(false)
    }
  }

  return <div className="auth-page">
    <section className="auth-showcase">
      <div className="auth-brand"><span className="brand-mark"><Building2 size={20} /></span><span>moneta<span className="brand-dot">.</span><small>PRIVATE BANKING</small></span></div>
      <div className="auth-showcase-main">
        <div className="showcase-chip"><Sparkles size={14} /> A clearer way to bank</div>
        <h1>Feel more in control<br />of your money.</h1>
        <p>Thoughtful tools for everyday banking, built around clarity, security and you.</p>
        <div className="showcase-features">
          <div><span><Activity size={17} /></span><section><strong>See the full picture</strong><small>Balances and activity from your real accounts.</small></section></div>
          <div><span><ShieldCheck size={17} /></span><section><strong>Protected at every step</strong><small>Bank-verified transfers and account access.</small></section></div>
          <div><span><LockKeyhole size={17} /></span><section><strong>Your details stay yours</strong><small>Private sign-in with your existing bank session.</small></section></div>
        </div>
      </div>
      <div className="auth-showcase-foot"><ShieldCheck size={15} /> Secure access · Bank-verified information</div>
      <div className="showcase-orbit showcase-orbit-one" /><div className="showcase-orbit showcase-orbit-two" /><div className="showcase-glow" />
    </section>
    <section className="auth-main">
      <div className="auth-card">
        <div className="auth-badge"><LockKeyhole size={15} /> Your finances, in good hands</div>
        <h2>{register ? "A better way to bank." : "Welcome back."}</h2>
        <p className="auth-subtitle">{register ? "Create your secure Moneta account and make more room for what matters." : "Sign in to your secure banking space."}</p>
        {error && <div className="inline-error">{error}</div>}
        <form className="auth-form" onSubmit={submit}>
          {register && <label>Full name<div className="input-wrap"><input required maxLength={100} autoComplete="name" placeholder="Your name" value={form.name} onChange={event => setForm({ ...form, name: event.target.value })} /></div></label>}
          <label>Email address<div className="input-wrap"><input required type="email" autoComplete="email" placeholder="you@example.com" value={form.email} onChange={event => setForm({ ...form, email: event.target.value })} /></div></label>
          <label>Password<div className="input-wrap"><input required minLength={6} type={showPassword ? "text" : "password"} autoComplete={register ? "new-password" : "current-password"} placeholder="At least 6 characters" value={form.password} onChange={event => setForm({ ...form, password: event.target.value })} /><button type="button" className="password-toggle" onClick={() => setShowPassword(!showPassword)} aria-label="Toggle password visibility">{showPassword ? <EyeOff size={17} /> : <Eye size={17} />}</button></div></label>
          {register && <label>Confirm password<div className={`input-wrap ${form.confirmPassword && form.password !== form.confirmPassword ? "input-mismatch" : ""}`}><input required minLength={6} type={showConfirmPassword ? "text" : "password"} autoComplete="new-password" placeholder="Enter your password again" value={form.confirmPassword} onChange={event => setForm({ ...form, confirmPassword: event.target.value })} /><button type="button" className="password-toggle" onClick={() => setShowConfirmPassword(!showConfirmPassword)} aria-label="Toggle password confirmation visibility">{showConfirmPassword ? <EyeOff size={17} /> : <Eye size={17} />}</button></div>{form.confirmPassword && form.password !== form.confirmPassword && <small className="field-error">Passwords do not match yet.</small>}</label>}
          {!register && <div className="auth-forgot">Protected by your bank's secure sign-in</div>}
          <button className="button button-primary auth-submit" disabled={busy}>{busy ? "Please wait…" : register ? "Create secure account" : "Sign in securely"} <ArrowRight size={17} /></button>
        </form>
        <div className="auth-switch">{register ? "Already banking with us?" : "New to Moneta?"} <Link to={register ? "/login" : "/register"}>{register ? "Sign in" : "Open an account"}</Link></div>
        <div className="auth-security"><ShieldCheck size={16} /> <span>Protected sign-in</span><span className="security-separator">·</span><span><Check size={13} /> Private by design</span></div>
      </div>
      <div className="auth-footnote">By continuing, you agree to our Terms of Service and Privacy Policy.</div>
    </section>
  </div>
}
