export default function StatusBadge({ children, tone = "neutral", dot = false }) {
  return <span className={`status-badge ${tone}`}>{dot && <i />} {children}</span>;
}
