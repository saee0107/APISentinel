import { NavLink } from "react-router-dom";
import { Activity, BarChart3, BookOpen, ChevronLeft, Clock3, FileText, FlaskConical, LayoutDashboard, PanelLeftClose, Settings, ShieldCheck, WandSparkles } from "lucide-react";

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
  return <>
    {mobileOpen && <button className="mobile-scrim" aria-label="Close navigation" onClick={onNavigate} />}
    <aside className={`sidebar ${collapsed ? "is-collapsed" : ""} ${mobileOpen ? "mobile-open" : ""}`}>
      <div className="sidebar-brand"><NavLink to="/" className="brand" onClick={onNavigate}><span className="brand-mark"><ShieldCheck size={19} /></span>{!collapsed && <span>API<span className="brand-accent">Sentinel</span></span>}</NavLink><button className="icon-button sidebar-toggle" onClick={onToggle} aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}><PanelLeftClose size={17} /></button></div>
      {!collapsed && <div className="workspace-picker"><span className="workspace-avatar">N</span><span><strong>Northstar workspace</strong><small>Free plan</small></span><ChevronLeft size={14} className="workspace-chevron" /></div>}
      <div className="nav-section-label">WORKSPACE</div>
      <nav className="side-nav" aria-label="Main navigation">{items.map(({ label, to, icon: Icon, end }) => <NavLink key={to} to={to} end={end} title={collapsed ? label : undefined} onClick={onNavigate} className={({ isActive }) => `side-link ${isActive ? "active" : ""}`}><Icon size={17} strokeWidth={1.8} /><span>{label}</span>{label === "Automated tests" && !collapsed && <small className="nav-count">4</small>}</NavLink>)}</nav>
      {!collapsed && <div className="sidebar-bottom"><div className="upgrade-card"><div className="upgrade-icon"><WandSparkles size={16} /></div><strong>Build with confidence</strong><p>Explore API quality insights across your workspace.</p><NavLink to="/analytics" onClick={onNavigate}>View analytics <span>↗</span></NavLink></div><NavLink to="/settings" onClick={onNavigate} className={({ isActive }) => `side-link ${isActive ? "active" : ""}`}><Settings size={17} /><span>Settings</span></NavLink><div className="sidebar-footnote"><span className="online-dot" /> All systems operational</div></div>}
    </aside>
  </>;
}
