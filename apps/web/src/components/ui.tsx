import { useEffect, useRef, useState, type ButtonHTMLAttributes, type InputHTMLAttributes, type ReactNode } from "react";
import { ArrowDown, ArrowUp, ArrowUpDown, Check, ChevronDown, ChevronLeft, ChevronRight, Plus } from "lucide-react";
import { type ISODate, daysInMonth, parseISO, todayISO, toISO } from "@walletdefrag/domain";
import { fmtDate, LOCALE, sym } from "../lib/format";

export const cx = (...xs: (string | false | null | undefined)[]): string => xs.filter(Boolean).join(" ");

/* ---------- Buttons ---------- */

type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & { variant?: "default" | "primary" | "ghost" | "danger"; size?: "md" | "sm" };

export function Button({ variant = "default", size = "md", className, children, ...rest }: ButtonProps) {
  return (
    <button
      type="button"
      className={cx(
        "ctl inline-flex items-center justify-center gap-1.5 font-medium select-none whitespace-nowrap",
        size === "sm" && "ctl-sm",
        variant === "primary" && "ctl-primary",
        variant === "ghost" && "ctl-ghost",
        variant === "danger" && "ctl-danger",
        className,
      )}
      {...rest}
    >
      {children}
    </button>
  );
}

export function IconButton({ label, className, children, size = "md", ...rest }: ButtonProps & { label: string }) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      className={cx("ctl ctl-ghost inline-flex items-center justify-center", size === "sm" ? "ctl-sm !w-[30px] !px-0" : "!w-9 !px-0", className)}
      {...rest}
    >
      {children}
    </button>
  );
}

/* ---------- Fields ---------- */

export function Field({ label, hint, error, children, className }: { label: string; hint?: string; error?: string; children: ReactNode; className?: string }) {
  return (
    <div className={cx("flex flex-col gap-1.5", className)}>
      <span className="text-xs font-medium text-muted">{label}</span>
      {children}
      {error ? <p className="text-xs text-neg">{error}</p> : hint ? <p className="text-xs text-muted">{hint}</p> : null}
    </div>
  );
}

export function TextInput({ className, error, leading, trailing, ...rest }: InputHTMLAttributes<HTMLInputElement> & { error?: boolean; leading?: ReactNode; trailing?: ReactNode }) {
  return (
    <label className={cx("ctl ctl-input", error && "is-error", className)}>
      {leading}
      <input {...rest} />
      {trailing}
    </label>
  );
}

export function MoneyInput({ value, onChange, currency, error, className, ...rest }: Omit<InputHTMLAttributes<HTMLInputElement>, "value" | "onChange"> & { value: string; onChange: (text: string) => void; currency: string; error?: boolean }) {
  return (
    <label className={cx("ctl ctl-input", error && "is-error", className)}>
      <span className="text-muted text-sm select-none">{sym(currency)}</span>
      <input inputMode="decimal" autoComplete="off" value={value} onChange={(e) => onChange(e.target.value)} className="tnum" {...rest} />
      <span className="text-muted text-[11px] tracking-wider select-none">{currency}</span>
    </label>
  );
}

/* ---------- Switch ---------- */
export function Switch({ on, onChange, label, size = "md", className, ...rest }: { on: boolean; onChange: (on: boolean) => void; label: string; size?: "md" | "sm"; className?: string } & Omit<ButtonHTMLAttributes<HTMLButtonElement>, "onChange">) {
  return (
    <button type="button" role="switch" aria-checked={on} aria-label={label} title={label} {...rest}
      onClick={(e) => { e.stopPropagation(); onChange(!on); }}
      className={cx("switch", size === "sm" && "switch-sm", on && "is-on", className)}>
      <span className="switch-knob" />
    </button>
  );
}

/* ---------- Segmented ---------- */

export function Segmented<T extends string>({ options, value, onChange, size = "md", className }: {
  options: { value: T; label: ReactNode }[]; value: T; onChange: (v: T) => void; size?: "md" | "sm"; className?: string;
}) {
  return (
    <div className={cx("seg", size === "sm" && "seg-sm", className)} role="group">
      {options.map((o) => (
        <button key={o.value} type="button" className="seg-item" aria-pressed={o.value === value} onClick={() => onChange(o.value)}>
          {o.label}
        </button>
      ))}
    </div>
  );
}

/* ---------- Popover ---------- */

export function Popover({ open, onClose, trigger, children, align = "start", width, className, solid }: {
  open: boolean; onClose: () => void; trigger: ReactNode; children: ReactNode; align?: "start" | "end"; width?: number | string; className?: string;
  /** An opaque panel, for forms: nothing behind shows through the fields. */
  solid?: boolean;
}) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const onDoc = (e: MouseEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) onClose(); };
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    document.addEventListener("mousedown", onDoc);
    document.addEventListener("keydown", onKey);
    return () => { document.removeEventListener("mousedown", onDoc); document.removeEventListener("keydown", onKey); };
  }, [open, onClose]);
  return (
    <div ref={ref} className={cx("relative", className)}>
      {trigger}
      {open && (
        <div className={cx("menu absolute z-30 mt-1", solid && "menu-solid", align === "end" ? "right-0" : "left-0")} style={{ width: width ?? "100%", minWidth: 180 }}>
          {children}
        </div>
      )}
    </div>
  );
}

/* ---------- Select ---------- */

export interface Option<T extends string> { value: T; label: ReactNode; hint?: string }

export function Select<T extends string>({ value, options, onChange, placeholder, className, size = "md", footer }: {
  value: T | null; options: Option<T>[]; onChange: (v: T) => void; placeholder?: string; className?: string; size?: "md" | "sm"; footer?: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const cur = options.find((o) => o.value === value);
  return (
    <Popover open={open} onClose={() => setOpen(false)} className={className} trigger={
      <button type="button" className={cx("ctl w-full flex items-center justify-between gap-2 text-left", size === "sm" && "ctl-sm")} onClick={() => setOpen((o) => !o)} aria-haspopup="listbox" aria-expanded={open}>
        <span className={cx("truncate", !cur && "text-muted")}>{cur?.label ?? placeholder ?? "Select"}</span>
        <ChevronDown size={16} className="shrink-0 text-muted" />
      </button>
    }>
      <ul role="listbox" className="max-h-64 overflow-y-auto">
        {options.map((o) => (
          <li key={o.value}>
            <button type="button" role="option" aria-selected={o.value === value} className={cx("menu-item", o.value === value && "is-active")} onClick={() => { onChange(o.value); setOpen(false); }}>
              <span className="flex-1 truncate">{o.label}</span>
              {o.hint && <span className="text-muted text-xs">{o.hint}</span>}
              {o.value === value && <Check size={14} />}
            </button>
          </li>
        ))}
      </ul>
      {footer && <><div className="menu-sep" />{footer}</>}
    </Popover>
  );
}

/* ---------- Creatable combobox ---------- */

export interface ComboOption { value: string; label: string; hint?: string }
export type ComboPick = { kind: "option"; option: ComboOption } | { kind: "create"; value: string };

export function Combobox({ value, onChange, onPick, options, placeholder, allowCreate = true, createLabel, error, autoFocus, className, leading, testId }: {
  value: string; onChange: (text: string) => void; onPick: (pick: ComboPick) => void; options: ComboOption[]; placeholder?: string;
  allowCreate?: boolean; createLabel?: (v: string) => string; error?: boolean; autoFocus?: boolean; className?: string; leading?: ReactNode; testId?: string;
}) {
  const [open, setOpen] = useState(false);
  const [hl, setHl] = useState(0);
  const q = value.trim().toLowerCase();
  const filtered = q ? options.filter((o) => o.label.toLowerCase().includes(q)) : options;
  const exact = options.find((o) => o.label.toLowerCase() === q);
  const showCreate = allowCreate && q.length > 0 && !exact;
  const rows: ComboPick[] = [
    ...filtered.map((o): ComboPick => ({ kind: "option", option: o })),
    ...(showCreate ? [{ kind: "create", value: value.trim() } as ComboPick] : []),
  ];
  const pick = (p: ComboPick) => { onPick(p); setOpen(false); };
  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === "ArrowDown") { e.preventDefault(); setOpen(true); setHl((h) => Math.min(rows.length - 1, h + 1)); }
    else if (e.key === "ArrowUp") { e.preventDefault(); setHl((h) => Math.max(0, h - 1)); }
    else if (e.key === "Enter") {
      if (open && rows[hl]) { e.preventDefault(); pick(rows[hl]); }
      else if (exact) { e.preventDefault(); pick({ kind: "option", option: exact }); }
      else if (showCreate) { e.preventDefault(); pick({ kind: "create", value: value.trim() }); }
    } else if (e.key === "Escape") setOpen(false);
  };
  return (
    <Popover open={open && rows.length > 0} onClose={() => setOpen(false)} className={className} trigger={
      <label className={cx("ctl ctl-input", error && "is-error")}>
        {leading}
        <input
          role="combobox" aria-expanded={open} aria-autocomplete="list" autoComplete="off" autoFocus={autoFocus} data-testid={testId}
          value={value} placeholder={placeholder}
          onChange={(e) => { onChange(e.target.value); setOpen(true); setHl(0); }}
          onKeyDown={onKey}
        />
        <button type="button" tabIndex={-1} aria-label={open ? "Hide suggestions" : "Show suggestions"} className="shrink-0 text-muted hover:text-ink flex items-center"
          onMouseDown={(e) => e.preventDefault()} onClick={() => setOpen((o) => !o)}>
          <ChevronDown size={16} className={cx("transition-transform", open && "rotate-180")} />
        </button>
      </label>
    }>
      <ul role="listbox" className="max-h-64 overflow-y-auto">
        {rows.map((r, i) => (
          <li key={r.kind === "option" ? r.option.value : "__create"}>
            <button type="button" role="option" aria-selected={i === hl} className={cx("menu-item", i === hl && "is-hl")}
              onMouseDown={(e) => e.preventDefault()} onMouseEnter={() => setHl(i)} onClick={() => pick(r)}>
              {r.kind === "option" ? (
                <><span className="flex-1 truncate">{r.option.label}</span>{r.option.hint && <span className="text-muted text-xs">{r.option.hint}</span>}</>
              ) : (
                <><Plus size={14} className="text-accent" /><span className="flex-1 truncate">{createLabel ? createLabel(r.value) : `Create “${r.value}”`}</span></>
              )}
            </button>
          </li>
        ))}
      </ul>
    </Popover>
  );
}

/* ---------- Date picker ---------- */

const WEEKDAYS = ["Mo", "Tu", "We", "Th", "Fr", "Sa", "Su"];

export function DatePicker({ value, onChange, className, size = "md", error }: { value: ISODate; onChange: (v: ISODate) => void; className?: string; size?: "md" | "sm"; error?: boolean }) {
  const [open, setOpen] = useState(false);
  const { y, m } = parseISO(value);
  const [view, setView] = useState({ y, m });
  useEffect(() => { if (open) setView({ y, m }); }, [open, y, m]);
  const dim = daysInMonth(view.y, view.m);
  const firstDow = (new Date(Date.UTC(view.y, view.m - 1, 1)).getUTCDay() + 6) % 7; // Monday-first
  const cells: (number | null)[] = [...Array<null>(firstDow).fill(null), ...Array.from({ length: dim }, (_, i) => i + 1)];
  while (cells.length % 7) cells.push(null);
  const step = (n: number) => setView((v) => { const t = v.y * 12 + (v.m - 1) + n; return { y: Math.floor(t / 12), m: (t % 12) + 1 }; });
  const monthName = new Intl.DateTimeFormat(LOCALE, { month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(Date.UTC(view.y, view.m - 1, 1)));
  const today = todayISO();
  return (
    <Popover open={open} onClose={() => setOpen(false)} className={className} width={272} trigger={
      <button type="button" className={cx("ctl w-full flex items-center justify-between gap-2 text-left tnum", size === "sm" && "ctl-sm", error && "is-error")} onClick={() => setOpen((o) => !o)}>
        <span>{fmtDate(value)}</span>
        <ChevronDown size={16} className="shrink-0 text-muted" />
      </button>
    }>
      <div className="p-1">
        <div className="flex items-center justify-between mb-1">
          <IconButton size="sm" label="Previous month" onClick={() => step(-1)}><ChevronLeft size={16} /></IconButton>
          <span className="text-sm font-medium">{monthName}</span>
          <IconButton size="sm" label="Next month" onClick={() => step(1)}><ChevronRight size={16} /></IconButton>
        </div>
        <div className="grid grid-cols-7 text-center text-[11px] text-muted mb-1">{WEEKDAYS.map((d) => <span key={d}>{d}</span>)}</div>
        <div className="grid grid-cols-7 gap-0.5">
          {cells.map((d, i) => {
            if (d === null) return <span key={i} />;
            const iso = toISO(view.y, view.m, d);
            const sel = iso === value;
            return (
              <button key={i} type="button" onClick={() => { onChange(iso); setOpen(false); }}
                className={cx("h-8 rounded-[calc(var(--radius)-3px)] text-sm tnum hover:bg-surface-2", sel && "!bg-accent !text-accent-ink", iso === today && !sel && "font-semibold text-accent")}>
                {d}
              </button>
            );
          })}
        </div>
        <div className="menu-sep" />
        <button type="button" className="menu-item justify-center text-xs" onClick={() => { onChange(today); setOpen(false); }}>Today</button>
      </div>
    </Popover>
  );
}

/* ---------- Table sort header ---------- */

export function SortHeader({ label, active, dir, onClick, align = "left" }: { label: string; active: boolean; dir: "asc" | "desc"; onClick: () => void; align?: "left" | "right" }) {
  return (
    <th className={align === "right" ? "text-right" : "text-left"}>
      <button type="button" className={cx(active && "is-active")} onClick={onClick} aria-sort={active ? (dir === "asc" ? "ascending" : "descending") : "none"}>
        {label}
        {active ? (dir === "asc" ? <ArrowUp size={12} /> : <ArrowDown size={12} />) : <ArrowUpDown size={12} className="opacity-50" />}
      </button>
    </th>
  );
}
