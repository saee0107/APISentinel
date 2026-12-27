import { useEffect, useRef, useState } from "react";
import { Bell, ChevronDown, Command, LogOut, Menu, Search, Settings, UserRound } from "lucide-react";
import { Link, useNavigate } from "react-router-dom";
import { useAuth } from "../context/AuthContext";

const destinations = [
  { name: "Overview", path: "/" }, { name: "API Tester", path: "/tester" },
  { name: "Collections", path: "/collections" }, { name: "Automated tests", path: "/tests" },
  { name: "History", path: "/history" }, { name: "Analytics", path: "/analytics" },
  { name: "Quality analysis", path: "/quality" }, { name: "Reports", path: "/reports" }, { name: "Settings", path: "/settings" },
];

function initials(name = "User") {
  return name.split(/\s+/).filter(Boolean).slice(0, 2).map((part) => part[0].toUpperCase()).join("") || "U";
}

export default function Topbar({ title, onMenu }) {
  const [profileOpen, setProfileOpen] = useState(false);
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [query, setQuery] = useState("");
  const searchRef = useRef(null);
  const navigate = useNavigate();
  const { user, logout } = useAuth();
  const results = destinations.filter((item) => item.name.toLowerCase().includes(query.toLowerCase()));

  useEffect(() => {
    const onKeyDown = (event) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault(); setSearchOpen(true); window.requestAnimationFrame(() => searchRef.current?.focus());
      }
      if (event.key === "Escape") setSearchOpen(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const goTo = (path) => { navigate(path); setSearchOpen(false); setQuery(""); searchRef.current?.blur(); };
  const signOut = () => { logout(); setProfileOpen(false); navigate("/login", { replace: true }); };

  return <header className="topbar">
    <button className="icon-button mobile-menu" onClick={onMenu} aria-label="Open navigation"><Menu size={19} /></button>
    <div className="topbar-title"><div className="breadcrumb">Workspace <span>/</span> <strong>{title}</strong></div><h1>{title}</h1></div>
    <div className="topbar-tools">
      <div className={`global-search-wrap ${searchOpen ? "search-active" : ""}`}>
        <label className="global-search" onClick={() => { if (window.matchMedia("(max-width: 640px)").matches) { setSearchOpen(true); window.requestAnimationFrame(() => searchRef.current?.focus()); } }}><Search size={15} /><input ref={searchRef} placeholder="Search pages..." aria-label="Search workspace pages" value={query} onFocus={() => setSearchOpen(true)} onChange={(event) => { setQuery(event.target.value); setSearchOpen(true); }} /><kbd><Command size={10} /> K</kbd></label>
        {searchOpen && <><button className="search-dismiss" aria-label="Close search results" onClick={() => setSearchOpen(false)} /><div className="popover search-popover"><span className="popover-label">PAGES</span>{results.length ? results.map((item) => <button key={item.path} onMouseDown={(event) => event.preventDefault()} onClick={() => goTo(item.path)}><Search size={13} />{item.name}<span>↵</span></button>) : <p>No pages match “{query}”</p>}</div></>}
      </div>
      <div className="popover-wrap"><button className={`icon-button notification-button ${notificationsOpen ? "selected" : ""}`} aria-label="Notifications" onClick={() => { setNotificationsOpen(!notificationsOpen); setProfileOpen(false); }}><Bell size={17} /><i /></button>{notificationsOpen && <div className="popover notification-popover"><strong>You're all caught up</strong><p>Workspace updates and alerts will show here.</p></div>}</div>
      <div className="popover-wrap"><button className="profile-trigger" onClick={() => { setProfileOpen(!profileOpen); setNotificationsOpen(false); }} aria-expanded={profileOpen}><span className="profile-avatar">{initials(user?.name)}</span><span className="profile-name"><strong>{user?.name || "APISentinel user"}</strong><small>{user?.email || "Account"}</small></span><ChevronDown size={14} /></button>
        {profileOpen && <div className="popover profile-popover"><div className="popover-user"><strong>{user?.name}</strong><small>{user?.email}</small></div><Link to="/settings" onClick={() => setProfileOpen(false)}><UserRound size={15} /> Profile settings</Link><Link to="/settings" onClick={() => setProfileOpen(false)}><Settings size={15} /> Preferences</Link><button className="profile-logout" onClick={signOut}><LogOut size={15} /> Sign out</button></div>}
      </div>
    </div>
  </header>;
}
