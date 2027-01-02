import { useEffect, useState } from "react";
import { useOutletContext } from "react-router-dom";
import { Check, Moon, Sun, UserRound } from "lucide-react";
import { Button, Input, PageHeader } from "../components/ui";
import { useAuth } from "../context/AuthContext";
import { defaultRequestTimeout } from "../utils/userPreferences";

const failureMessage = (error) => error.response?.data?.message || error.userMessage || "Settings could not be saved. Please try again.";

export default function SettingsPage() {
  const { theme, setTheme } = useOutletContext();
  const { user, saveUser } = useAuth();
  const [name, setName] = useState(user?.name || "");
  const [email, setEmail] = useState(user?.email || "");
  const [timeout, setTimeoutValue] = useState(String(defaultRequestTimeout(user)));
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    setName(user?.name || "");
    setEmail(user?.email || "");
    setTimeoutValue(String(defaultRequestTimeout(user)));
  }, [user?.name, user?.email, user?.defaultTimeout]);

  async function saveSettings(event) {
    event.preventDefault();
    if (saving) return;
    setSaving(true);
    setSaved(false);
    setError("");
    try {
      const updated = await saveUser({ name: name.trim(), email: email.trim(), theme, defaultTimeout: Number(timeout) });
      setName(updated.name);
      setEmail(updated.email);
      setTheme(updated.theme);
      setSaved(true);
    } catch (failure) {
      setError(failureMessage(failure));
    } finally {
      setSaving(false);
    }
  }

  const initials = name.trim().split(/\s+/).filter(Boolean).slice(0, 2).map((part) => part[0].toUpperCase()).join("") || "U";

  return <div className="page-stack"><PageHeader eyebrow="ACCOUNT PREFERENCES" title="Settings" description="Update your account details and request defaults." actions={<Button type="submit" form="settings-form" disabled={saving}>{saved ? <Check size={16} /> : null}{saving ? "Saving…" : saved ? "Changes saved" : "Save changes"}</Button>} />
    <form id="settings-form" className="panel settings-panel" onSubmit={saveSettings}>
      <div className="settings-section-head"><div className="settings-section-icon"><UserRound size={17} /></div><div><h2>Profile</h2><p>Your account information</p></div></div>
      <div className="profile-settings-row"><span className="profile-avatar large">{initials}</span><div className="settings-form-grid"><label className="form-label">Full name<Input autoComplete="name" maxLength={100} required value={name} onChange={(event) => setName(event.target.value)} /></label><label className="form-label">Email address<Input autoComplete="email" maxLength={254} required type="email" value={email} onChange={(event) => setEmail(event.target.value)} /></label></div></div>
      <div className="settings-divider" />
      <div className="settings-section-head"><div className="settings-section-icon"><Sun size={17} /></div><div><h2>Preferences</h2><p>Personalize how APISentinel looks and behaves.</p></div></div>
      <div className="preference-row"><div><strong>Appearance</strong><p>Choose your preferred theme.</p></div><div className="theme-options">{["Light", "Dark", "System"].map((item) => <button type="button" key={item} onClick={() => { setTheme(item); setSaved(false); }} className={theme === item ? "selected" : ""}>{item === "Dark" ? <Moon size={14} /> : <Sun size={14} />}{item}</button>)}</div></div>
      <div className="preference-row"><div><strong>Default request timeout</strong><p>Used for new API Tester requests. Maximum 30 seconds.</p></div><label className="filter-select"><select value={timeout} onChange={(event) => { setTimeoutValue(event.target.value); setSaved(false); }} aria-label="Default request timeout">{[1000, 5000, 10000, 15000, 30000].map((milliseconds) => <option key={milliseconds} value={milliseconds}>{milliseconds / 1000} {milliseconds === 1000 ? "second" : "seconds"}</option>)}</select></label></div>
      {error && <div className="request-error" role="alert">{error}</div>}{saved && <div className="inline-notice" role="status">Your profile and preferences are saved.</div>}
    </form>
  </div>;
}
