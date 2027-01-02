import { NavLink } from "react-router-dom";
import { Activity, BarChart3, BookOpen, Clock3, FileText, FlaskConical, LayoutDashboard, PanelLeftClose, Settings, ShieldCheck, WandSparkles } from "lucide-react";
import { useAuth } from "../context/AuthContext";

const items = [
  { label: "Overview", to: "/", icon: LayoutDashboard, end: true },
  { label: "API Tester", to: "/tester", icon: Activity },
  { label: "Collections", to: "/collections", icon: BookOpen },
  { label: "Automated tests", to: "/tests", icon: FlaskConical },
  { label: "History", to: "/history", icon: Clock3 },
  { label: "Analytics", to: "/analytics", icon: BarChart3 },
  { label: "Quality analysis", to: "/quality", icon: WandSparkles },
  { label: "Reports", to: "/reports", icon: FileText },
];

export default function Sidebar({ collapsed, onToggle, mobileOpen, onNavigate }) {
  const { user } = useAuth();
  const initials = user?.name?.split(/\s+/).filter(Boolean).slice(0, 2).map((part) => part[0].toUpperCase()).join("") || "U";
  return <>
    {mobileOpen && <button className="mobile-scrim" aria-label="Close navigation" onClick={onNavigate} />}
    <aside className={`sidebar ${collapsed ? "is-collapsed" : ""} ${mobileOpen ? "mobile-open" : ""}`}>
      <div className="sidebar-brand"><NavLink to="/" className="brand" onClick={onNavigate}><span className="brand-mark"><ShieldCheck size={19} /></span>{!collapsed && <span>API<span className="brand-accent">Sentinel</span></span>}</NavLink><button className="icon-button sidebar-toggle" onClick={onToggle} aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}><PanelLeftClose size={17} /></button></div>
      {!collapsed && <div className="workspace-picker"><span className="workspace-avatar">{initials}</span><span><strong>{user?.name || "Account"}</strong><small>{user?.email || "Signed in"}</small></span></div>}
      <div className="nav-section-label">NAVIGATION</div>
      <nav className="side-nav" aria-label="Main navigation">{items.map(({ label, to, icon: Icon, end }) => <NavLink key={to} to={to} end={end} title={collapsed ? label : undefined} onClick={onNavigate} className={({ isActive }) => `side-link ${isActive ? "active" : ""}`}><Icon size={17} strokeWidth={1.8} /><span>{label}</span></NavLink>)}</nav>
      {!collapsed && <div className="sidebar-bottom"><div className="upgrade-card"><div className="upgrade-icon"><WandSparkles size={16} /></div><strong>Build with confidence</strong><p>Explore quality insights across your API activity.</p><NavLink to="/analytics" onClick={onNavigate}>View analytics <span>→</span></NavLink></div><NavLink to="/settings" onClick={onNavigate} className={({ isActive }) => `side-link ${isActive ? "active" : ""}`}><Settings size={17} /><span>Settings</span></NavLink></div>}
    </aside>
  </>;
}
