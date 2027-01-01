// The interface kit: a small set of parts every page is built from, so the whole
// application looks and behaves the same way.
import { cloneElement, createContext, isValidElement, useCallback, useContext, useEffect, useId, useRef, useState, type ButtonHTMLAttributes, type ChangeEvent, type InputHTMLAttributes, type ReactElement, type ReactNode, type SelectHTMLAttributes, type TextareaHTMLAttributes } from "react";
import { AlertCircle, AlertTriangle, CheckCircle2, Info, Loader2, X } from "lucide-react";
import { Link } from "../lib/router";
import { initials } from "../lib/format";

/* ────────────────────────────── Buttons ────────────────────────────── */

type ButtonVariant = "primary" | "gold" | "secondary" | "ghost" | "danger";
type ButtonSize = "sm" | "md" | "lg";

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  loading?: boolean;
  icon?: ReactNode;
  block?: boolean;
}

const buttonClass = (variant: ButtonVariant, size: ButtonSize, block = false, extra = "") =>
  `btn btn--${variant} btn--${size}${block ? " btn--block" : ""}${extra ? ` ${extra}` : ""}`;

export function Button({ variant = "primary", size = "md", loading = false, icon, block, className = "", children, disabled, type = "button", ...rest }: ButtonProps) {
  return (
    <button type={type} className={buttonClass(variant, size, block, className)} disabled={disabled || loading} aria-busy={loading || undefined} {...rest}>
      {loading ? <Loader2 size={16} className="spin" aria-hidden /> : icon}
      {children}
    </button>
  );
}

export function LinkButton({ to, variant = "secondary", size = "md", icon, block, className = "", children }: { to: string; variant?: ButtonVariant; size?: ButtonSize; icon?: ReactNode; block?: boolean; className?: string; children: ReactNode }) {
  return (
    <Link to={to} className={buttonClass(variant, size, block, className)}>
      {icon}
      {children}
    </Link>
  );
}

/* ────────────────────────────── Notices ────────────────────────────── */

type Tone = "info" | "success" | "warning" | "danger";

const TONE_ICON = { info: Info, success: CheckCircle2, warning: AlertTriangle, danger: AlertCircle } as const;

export function Notice({ tone = "info", title, children, className = "" }: { tone?: Tone; title?: ReactNode; children: ReactNode; className?: string }) {
  const Icon = TONE_ICON[tone];
  return (
    <div className={`notice notice--${tone} ${className}`.trim()} role={tone === "danger" || tone === "warning" ? "alert" : "status"}>
      <Icon size={18} className="notice__icon" aria-hidden />
      <div className="notice__text">
        {title ? <strong className="notice__title">{title}</strong> : null}
        <div>{children}</div>
      </div>
    </div>
  );
}

/** The message shown when something did not work. */
export function ErrorText({ children }: { children: ReactNode }) {
  if (!children) return null;
  return (
    <p className="error-text" role="alert">
      <AlertCircle size={15} aria-hidden /> {children}
    </p>
  );
}

export function Loading({ label = "Loading…", className = "" }: { label?: string; className?: string }) {
  return (
    <div className={`loading ${className}`.trim()} role="status" aria-live="polite">
      <Loader2 size={20} className="spin" aria-hidden /> <span>{label}</span>
    </div>
  );
}

export function EmptyState({ icon, title, description, action }: { icon?: ReactNode; title: string; description?: ReactNode; action?: ReactNode }) {
  return (
    <div className="empty">
      {icon ? <div className="empty__icon">{icon}</div> : null}
      <h3 className="empty__title">{title}</h3>
      {description ? <p className="empty__text">{description}</p> : null}
      {action ? <div className="empty__action">{action}</div> : null}
    </div>
  );
}

/* ────────────────────────────── Layout ────────────────────────────── */

export function Stack({ children, className = "" }: { children: ReactNode; className?: string }) {
  return <div className={`stack ${className}`.trim()}>{children}</div>;
}

export function Cluster({ children, className = "" }: { children: ReactNode; className?: string }) {
  return <div className={`cluster ${className}`.trim()}>{children}</div>;
}

export function Card({ title, description, actions, children, className = "", flush = false }: { title?: ReactNode; description?: ReactNode; actions?: ReactNode; children: ReactNode; className?: string; flush?: boolean }) {
  return (
    <section className={`card ${className}`.trim()}>
      {title || actions ? (
        <header className="card__head">
          <div className="card__heading">
            {title ? <h2 className="card__title">{title}</h2> : null}
            {description ? <p className="card__desc">{description}</p> : null}
          </div>
          {actions ? <div className="card__actions">{actions}</div> : null}
        </header>
      ) : null}
      <div className={flush ? "card__flush" : "card__body"}>{children}</div>
    </section>
  );
}

export function PageHeader({ title, description, actions, back }: { title: ReactNode; description?: ReactNode; actions?: ReactNode; back?: { to: string; label: string } }) {
  return (
    <header className="page-head">
      {back ? <Link to={back.to} className="back-link">← {back.label}</Link> : null}
      <div className="page-head__row">
        <div>
          <h1 className="page-head__title">{title}</h1>
          {description ? <p className="page-head__desc">{description}</p> : null}
        </div>
        {actions ? <div className="page-head__actions">{actions}</div> : null}
      </div>
    </header>
  );
}

export function Grid({ children, columns = 2, className = "" }: { children: ReactNode; columns?: 1 | 2 | 3 | 4; className?: string }) {
  return <div className={`grid grid--${columns} ${className}`.trim()}>{children}</div>;
}

export function Stat({ label, value, hint, tone }: { label: ReactNode; value: ReactNode; hint?: ReactNode; tone?: "default" | "good" | "warn" | "bad" }) {
  return (
    <div className={`stat stat--${tone ?? "default"}`}>
      <div className="stat__value">{value}</div>
      <div className="stat__label">{label}</div>
      {hint ? <div className="stat__hint">{hint}</div> : null}
    </div>
  );
}

export function Progress({ value, max = 100, label }: { value: number; max?: number; label: string }) {
  const percent = max > 0 ? Math.max(0, Math.min(100, (value / max) * 100)) : 0;
  return (
    <div className="progress" role="progressbar" aria-label={label} aria-valuenow={Math.round(percent)} aria-valuemin={0} aria-valuemax={100}>
      <span style={{ width: `${percent}%` }} />
    </div>
  );
}

/* ────────────────────────────── Forms ────────────────────────────── */

interface FieldProps {
  label: string;
  hint?: ReactNode;
  error?: ReactNode | null;
  required?: boolean;
  id?: string;
  children: ReactNode;
}

/** A label, the control, and its hint or error, correctly wired for screen readers. */
export function Field({ label, hint, error, required, id, children }: FieldProps) {
  const automatic = useId();
  const fieldId = id ?? automatic;
  const control = isValidElement(children) ? cloneElement(children as ReactElement<Record<string, unknown>>, { id: fieldId, "aria-invalid": error ? true : undefined, "aria-describedby": error || hint ? `${fieldId}-text` : undefined }) : children;
  return (
    <div className={`field${error ? " field--error" : ""}`}>
      <label className="field__label" htmlFor={fieldId}>
        {label}
        {required ? <span className="field__req" aria-hidden> Required</span> : null}
      </label>
      {control}
      {error ? (
        <p className="field__error" id={`${fieldId}-text`} role="alert">{error}</p>
      ) : hint ? (
        <p className="field__hint" id={`${fieldId}-text`}>{hint}</p>
      ) : null}
    </div>
  );
}

export function Input({ className = "", ...rest }: Omit<InputHTMLAttributes<HTMLInputElement>, "className"> & { className?: string }) {
  return <input className={`input ${className}`.trim()} {...rest} />;
}

export function Textarea({ className = "", rows = 4, ...rest }: Omit<TextareaHTMLAttributes<HTMLTextAreaElement>, "className"> & { className?: string }) {
  return <textarea className={`input input--area ${className}`.trim()} rows={rows} {...rest} />;
}

export function Select({ className = "", children, ...rest }: Omit<SelectHTMLAttributes<HTMLSelectElement>, "className"> & { className?: string; children: ReactNode }) {
  return (
    <div className="select-wrap">
      <select className={`input select ${className}`.trim()} {...rest}>{children}</select>
    </div>
  );
}

export function Toggle({ label, hint, ...rest }: { label: ReactNode; hint?: ReactNode } & Omit<InputHTMLAttributes<HTMLInputElement>, "className">) {
  return (
    <label className="toggle">
      <input type="checkbox" {...rest} />
      <span className="toggle__track" aria-hidden><span className="toggle__thumb" /></span>
      <span className="toggle__text">
        <span>{label}</span>
        {hint ? <span className="toggle__hint">{hint}</span> : null}
      </span>
    </label>
  );
}

/** The simplest useful controlled-form helper: values plus one change handler per field. */
export function useForm<T extends Record<string, unknown>>(initial: T) {
  const [values, setValues] = useState<T>(initial);
  const set = <K extends keyof T>(name: K) => (event: ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => {
    const target = event.target;
    const value = target instanceof HTMLInputElement && target.type === "checkbox" ? target.checked : target.value;
    setValues((current) => ({ ...current, [name]: value }));
  };
  return {
    values,
    set,
    setValues,
    patch: (patch: Partial<T>) => setValues((current) => ({ ...current, ...patch })),
    reset: () => setValues(initial),
  };
}

/* ────────────────────────────── Display ────────────────────────────── */

export function Badge({ tone = "neutral", children, className = "" }: { tone?: "neutral" | "blue" | "gold" | "green" | "red" | "navy"; children: ReactNode; className?: string }) {
  return <span className={`badge badge--${tone} ${className}`.trim()}>{children}</span>;
}

export function Avatar({ name, url, size = "md" }: { name?: string | null; url?: string | null; size?: "sm" | "md" | "lg" }) {
  if (url) return <img className={`avatar avatar--${size}`} src={url} alt="" />;
  return <span className={`avatar avatar--${size}`} aria-hidden>{initials(name)}</span>;
}

export function KeyValues({ items, className = "" }: { items: Array<{ label: string; value: ReactNode }>; className?: string }) {
  return (
    <dl className={`key-values ${className}`.trim()}>
      {items.map((item) => (
        <div className="key-values__row" key={item.label}>
          <dt>{item.label}</dt>
          <dd>{item.value}</dd>
        </div>
      ))}
    </dl>
  );
}

/* ────────────────────────────── Tables ────────────────────────────── */

export interface Column<T> {
  key: string;
  label: string;
  align?: "left" | "right" | "center";
  render?: (row: T) => ReactNode;
  /** Hidden on narrow screens, where space is short. */
  secondary?: boolean;
}

export function Table<T>({ columns, rows, rowKey, empty }: { columns: Array<Column<T>>; rows: T[]; rowKey: (row: T) => string | number; empty?: ReactNode }) {
  return (
    <div className="table-wrap">
      <table className="table">
        <thead>
          <tr>
            {columns.map((column) => (
              <th key={column.key} scope="col" className={`${column.align ? `is-${column.align}` : ""}${column.secondary ? " is-secondary" : ""}`}>{column.label}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={rowKey(row)}>
              {columns.map((column) => (
                <td key={column.key} className={`${column.align ? `is-${column.align}` : ""}${column.secondary ? " is-secondary" : ""}`}>{column.render ? column.render(row) : String((row as Record<string, unknown>)[column.key] ?? "—")}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      {rows.length === 0 ? <div className="table__empty">{empty ?? <p className="muted">Nothing to show yet.</p>}</div> : null}
    </div>
  );
}

/* ────────────────────────────── Tabs ────────────────────────────── */

export interface TabItem { id: string; label: string; count?: number }

export function Tabs({ tabs, active, onChange, label = "Sections" }: { tabs: TabItem[]; active: string; onChange: (id: string) => void; label?: string }) {
  return (
    <div className="tabs" role="tablist" aria-label={label}>
      {tabs.map((tab) => (
        <button key={tab.id} type="button" role="tab" aria-selected={active === tab.id} className={`tabs__tab${active === tab.id ? " is-active" : ""}`} onClick={() => onChange(tab.id)}>
          {tab.label}
          {tab.count !== undefined ? <span className="tabs__count">{tab.count}</span> : null}
        </button>
      ))}
    </div>
  );
}

/* ────────────────────────────── Dialog ────────────────────────────── */

export function Dialog({ open, onClose, title, description, children, footer, wide }: { open: boolean; onClose: () => void; title: ReactNode; description?: ReactNode; children: ReactNode; footer?: ReactNode; wide?: boolean }) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  useEffect(() => {
    const element = ref.current;
    if (!element) return;
    if (open && !element.open) element.showModal();
    else if (!open && element.open) element.close();
  }, [open]);
  return (
    <dialog
      ref={ref}
      className={`dialog${wide ? " dialog--wide" : ""}`}
      aria-labelledby={titleId}
      onClose={onClose}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div className="dialog__panel">
        <header className="dialog__head">
          <div>
            <h2 id={titleId} className="dialog__title">{title}</h2>
            {description ? <p className="dialog__desc">{description}</p> : null}
          </div>
          <button type="button" className="icon-btn" aria-label="Close" onClick={onClose}><X size={18} /></button>
        </header>
        <div className="dialog__body">{children}</div>
        {footer ? <footer className="dialog__foot">{footer}</footer> : null}
      </div>
    </dialog>
  );
}

/* ────────────────────────────── Toasts ────────────────────────────── */

type ShowToast = (message: string, tone?: Tone) => void;
const ToastContext = createContext<ShowToast>(() => undefined);

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Array<{ id: number; message: string; tone: Tone }>>([]);
  const show = useCallback<ShowToast>((message, tone = "success") => {
    const id = Date.now() + Math.random();
    setToasts((current) => [...current.slice(-3), { id, message, tone }]);
    window.setTimeout(() => setToasts((current) => current.filter((toast) => toast.id !== id)), 6_000);
  }, []);
  return (
    <ToastContext.Provider value={show}>
      {children}
      <div className="toasts" aria-live="polite">
        {toasts.map((toast) => {
          const Icon = TONE_ICON[toast.tone];
          return (
            <div key={toast.id} className={`toast toast--${toast.tone}`}>
              <Icon size={18} aria-hidden /> <span>{toast.message}</span>
            </div>
          );
        })}
      </div>
    </ToastContext.Provider>
  );
}

export const useToast = () => useContext(ToastContext);

/** Asks for confirmation before something hard to undo. */
export function confirmed(message: string): boolean {
  return typeof window !== "undefined" ? window.confirm(message) : false;
}
