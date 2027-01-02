import { useEffect, useState } from "react";
import { Outlet, useLocation, useNavigate } from "react-router-dom";
import Sidebar from "../components/Sidebar";
import Topbar from "../components/Topbar";
import { useAuth } from "../context/AuthContext";

const titles = { "/": "Overview", "/tester": "API Tester", "/collections": "Collections", "/tests": "Automated tests", "/history": "History", "/analytics": "Analytics", "/quality": "Quality analysis", "/reports": "Reports", "/settings": "Settings" };

export default function AppLayout() {
  const { user } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const [authNotice, setAuthNotice] = useState("");
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [theme, setTheme] = useState(user?.theme || "Dark");
  useEffect(() => { if (user?.theme) setTheme(user.theme); }, [user?.theme]);
  useEffect(() => {
    const resolvedTheme = theme === "System" ? (window.matchMedia("(prefers-color-scheme: light)").matches ? "light" : "dark") : theme.toLowerCase();
    document.documentElement.dataset.theme = resolvedTheme;
  }, [theme]);
  useEffect(() => {
    if (!location.state?.authNotice) return;
    setAuthNotice(location.state.authNotice);
    navigate(location.pathname, { replace: true, state: null });
  }, [location.pathname, location.state?.authNotice, navigate]);
  useEffect(() => {
    if (!authNotice) return undefined;
    const timer = window.setTimeout(() => setAuthNotice(""), 6000);
    return () => window.clearTimeout(timer);
  }, [authNotice]);
  const title = location.pathname.startsWith("/collections/") ? "Collection" : titles[location.pathname] || "Workspace";
  return <div className={`app-shell ${collapsed ? "sidebar-collapsed" : ""}`}>
    <Sidebar collapsed={collapsed} onToggle={() => setCollapsed((value) => !value)} mobileOpen={mobileOpen} onNavigate={() => setMobileOpen(false)} />
    <div className="app-frame"><Topbar title={title} onMenu={() => setMobileOpen(true)} /><main className="app-main"><div className="content-wrap">{authNotice && <div className="auth-app-notice" role="status">{authNotice}</div>}<Outlet context={{ theme, setTheme }} /></div></main></div>
  </div>;
}
