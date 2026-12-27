import { useEffect } from "react";
import { ChevronDown, X } from "lucide-react";

export function Button({ children, variant = "primary", size = "md", className = "", ...props }) {
  return <button className={`button button-${variant} button-${size} ${className}`} {...props}>{children}</button>;
}

export function Input({ className = "", ...props }) {
  return <input className={`field ${className}`} {...props} />;
}

export function Dropdown({ label, children, className = "" }) {
  return <details className={`dropdown ${className}`}><summary>{label}<ChevronDown size={14} /></summary><div className="dropdown-menu">{children}</div></details>;
}

export function Modal({ open, onClose, title, description, children, footer }) {
  useEffect(() => {
    if (!open) return undefined;
    const onKeyDown = (event) => event.key === "Escape" && onClose();
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onClose]);
  if (!open) return null;
  return <div className="modal-backdrop" role="presentation" onMouseDown={(event) => event.target === event.currentTarget && onClose()}>
    <section className="modal" role="dialog" aria-modal="true" aria-labelledby="modal-title">
      <div className="modal-head"><div><h2 id="modal-title">{title}</h2>{description && <p>{description}</p>}</div><button className="icon-button" onClick={onClose} aria-label="Close dialog"><X size={18} /></button></div>
      <div className="modal-body">{children}</div>{footer && <div className="modal-foot">{footer}</div>}
    </section>
  </div>;
}

export function PageHeader({ eyebrow, title, description, actions, children }) {
  return <div className="page-header"><div className="page-heading">{eyebrow && <div className="eyebrow">{eyebrow}</div>}<h1>{title}</h1><p>{description}</p>{children}</div>{actions && <div className="page-actions">{actions}</div>}</div>;
}

export function EmptyState({ icon: Icon, title, description, action }) {
  return <div className="empty-state"><div className="empty-icon">{Icon && <Icon size={21} />}</div><h3>{title}</h3><p>{description}</p>{action}</div>;
}

export function LoadingState({ label = "Loading your workspace" }) {
  return <div className="loading-state"><span className="spinner" />{label}</div>;
}
