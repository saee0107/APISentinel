import { useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { ArrowRight, ShieldCheck } from "lucide-react";
import { useAuth } from "../context/AuthContext";

function messageFromError(error) {
  if (error.userMessage) return error.userMessage;
  if (error.response?.status === 409) return "An account with this email already exists. Sign in or use another email.";
  return error.message || "Authentication failed. Please try again.";
}

export default function AuthPage({ mode = "login" }) {
  const isRegister = mode === "register";
  const { login, register } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [form, setForm] = useState({ name: "", email: "", password: "", confirmPassword: "" });
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const update = (event) => setForm((current) => ({ ...current, [event.target.name]: event.target.value }));

  async function submit(event) {
    event.preventDefault(); setError("");
    const name = form.name.trim();
    const email = form.email.trim().toLowerCase();
    if (isRegister && !name) { setError("Enter your name to create an account."); return; }
    if (!email || !form.password) { setError("Enter your email and password."); return; }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) { setError("Enter a valid email address."); return; }
    if (isRegister && Array.from(form.password).length < 8) { setError("Your password must be at least 8 characters long."); return; }
    if (isRegister && new TextEncoder().encode(form.password).length > 72) { setError("Your password must not exceed 72 UTF-8 bytes."); return; }
    if (isRegister && form.password !== form.confirmPassword) { setError("The passwords do not match."); return; }
    setSubmitting(true);
    try {
      if (isRegister) {
        await register({ name, email, password: form.password });
        navigate("/", { replace: true, state: { authNotice: "Your account is ready. Welcome to APISentinel." } });
      } else {
        await login({ email, password: form.password });
        const target = location.state?.from;
        const path = typeof target?.pathname === "string" && target.pathname.startsWith("/") && !target.pathname.startsWith("//")
          ? `${target.pathname}${target.search || ""}${target.hash || ""}` : "/";
        navigate(path, { replace: true });
      }
    } catch (failure) { setError(messageFromError(failure)); }
    finally { setSubmitting(false); }
  }

  return <main className="auth-screen"><div className="auth-decoration auth-decoration-one" /><div className="auth-decoration auth-decoration-two" />
    <Link className="auth-brand" to={isRegister ? "/register" : "/login"}><span className="brand-mark"><ShieldCheck size={19} /></span><span>API<span className="brand-accent">Sentinel</span></span></Link>
    <section className="auth-card"><div className="auth-card-heading"><span className="eyebrow">{isRegister ? "START BUILDING WITH CONFIDENCE" : "WELCOME BACK"}</span><h1>{isRegister ? "Create your account" : "Sign in to APISentinel"}</h1><p>{isRegister ? "One workspace for testing and understanding your APIs." : "Continue to your API quality workspace."}</p></div>
      {error && <div className="auth-message auth-message-error" role="alert">{error}</div>}
      <form className="auth-form" onSubmit={submit} noValidate>
        {isRegister && <label>Full name<input autoComplete="name" name="name" type="text" maxLength={100} value={form.name} onChange={update} placeholder="Your name" required /></label>}
        <label>Email address<input autoComplete="email" name="email" type="email" maxLength={254} value={form.email} onChange={update} placeholder="you@company.com" required /></label>
        <label>Password<input autoComplete={isRegister ? "new-password" : "current-password"} name="password" type="password" value={form.password} onChange={update} placeholder={isRegister ? "At least 8 characters" : "Your password"} required />{isRegister && <small>8 characters minimum, up to 72 UTF-8 bytes.</small>}</label>
        {isRegister && <label>Confirm password<input autoComplete="new-password" name="confirmPassword" type="password" value={form.confirmPassword} onChange={update} placeholder="Re-enter your password" required /></label>}
        <button className="button button-primary auth-submit" type="submit" disabled={submitting}>{submitting ? (isRegister ? "Creating account…" : "Signing in…") : (isRegister ? "Create account" : "Sign in")} {!submitting && <ArrowRight size={15} />}</button>
      </form>
      <div className="auth-switch">{isRegister ? <>Already have an account? <Link to="/login">Sign in</Link></> : <>New to APISentinel? <Link to="/register">Create an account</Link></>}</div>
    </section>
  </main>;
}
