export default function StatCard({ label, value, change, icon: Icon, color = "blue", note }) {
  return <article className="stat-card"><div className="stat-top"><span>{label}</span><span className={`stat-icon ${color}`}><Icon size={17} /></span></div><div className="stat-value">{value}</div><div className="stat-bottom">{change && <span className="stat-change">{change}</span>}<span>{note || "vs. previous period"}</span></div></article>;
}
