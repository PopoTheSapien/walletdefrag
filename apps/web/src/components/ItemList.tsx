import { useEffect, useState, type CSSProperties } from "react";
import { ChevronDown, Pencil, Plus } from "lucide-react";
import { frequencyLabel, isOn, monthlyEquivalent, sortBy, todayISO, type Item, type Kind } from "@walletdefrag/domain";
import { firstOfMonth } from "../store/draft";
import { fmtDate, fmtMoney } from "../lib/format";
import { useActiveProject, useStore } from "../store/useStore";
import { IconButton, Switch, cx } from "./ui";
import { ItemEditor, Swatch } from "./ItemForm";

interface Row { item: Item; category: string; hue: number; monthly: number }

/** Donut of the group's items by share, coloured by category. */
export function Ring({ segments, size = 40, width = 6, className }: { segments: { share: number; hue: number }[]; size?: number; width?: number; className?: string }) {
  const r = (size - width) / 2, c = 2 * Math.PI * r;
  let offset = 0;
  return (
    <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className={cx("shrink-0 -rotate-90", className)} aria-hidden>
      <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--surface-2)" strokeWidth={width} />
      {segments.filter((s) => s.share > 0).map((s, i) => {
        const len = Math.max(0, Math.min(1, s.share)) * c;
        const el = <circle key={i} cx={size / 2} cy={size / 2} r={r} fill="none" stroke={`oklch(var(--block-l) var(--block-c) ${s.hue})`} strokeWidth={width}
          strokeDasharray={`${Math.max(0, len - 1.5)} ${c}`} strokeDashoffset={-offset} strokeLinecap="butt" />;
        offset += len;
        return el;
      })}
    </svg>
  );
}

/** "Monthly", "Monthly to Jun 2027", "Once on 15 Mar 2027", "Weekly from 1 Feb 2027". */
function scheduleLabel(s: Item["schedule"]): string {
  if (s.frequency === "once") return `Once, ${fmtDate(s.start)}`;
  const parts = [frequencyLabel(s.frequency)];
  if (s.start > firstOfMonth(todayISO())) parts.push(`from ${fmtDate(s.start)}`);
  if (s.end) parts.push(`to ${fmtDate(s.end)}`);
  return parts.join(" ");
}

export function ItemList() {
  const project = useActiveProject();
  const startEdit = useStore((s) => s.startEdit);
  const startNew = useStore((s) => s.startNew);
  const cancelDraft = useStore((s) => s.cancelDraft);
  const setItemEnabled = useStore((s) => s.setItemEnabled);
  const editingId = useStore((s) => s.editingId);
  // A quick one-off is typed in the flow, so the cards leave it alone.
  const draftKind = useStore((s) => (s.quick ? null : s.draft?.kind ?? null));
  const setHover = useStore((s) => s.setHover);
  const [open, setOpen] = useState<Record<Kind, boolean>>({ income: true, expense: true });
  // The group being edited or added to is always open.
  useEffect(() => { if (draftKind) setOpen((o) => (o[draftKind] ? o : { ...o, [draftKind]: true })); }, [draftKind, editingId]);
  if (!project) return null;
  const empty = project.items.length === 0;

  const code = project.currency;
  const rows: Row[] = project.items.map((item) => {
    const c = project.categories.find((x) => x.id === item.categoryId);
    return { item, category: c?.name ?? "—", hue: c?.hue ?? 230, monthly: isOn(item) ? monthlyEquivalent(item.amount, item.schedule.frequency) : 0 };
  });
  // Biggest first by the item's own monthly amount, on or off, so switching one off never moves it.
  const group = (kind: Kind) => sortBy(rows.filter((r) => r.item.kind === kind), (r) => monthlyEquivalent(r.item.amount, r.item.schedule.frequency), "desc");
  const incomeRows = group("income"), expenseRows = group("expense");
  const incomeM = incomeRows.reduce((t, r) => t + r.monthly, 0);
  const expenseM = expenseRows.reduce((t, r) => t + r.monthly, 0);

  const Group = ({ kind, title, list, total }: { kind: Kind; title: string; list: Row[]; total: number }) => {
    const isOpen = open[kind];
    const adding = draftKind === kind && editingId === null;
    // Collapsing a card ends any edit inside it; nothing stays half-edited out of sight.
    const toggle = () => { if (isOpen && draftKind === kind) cancelDraft(); setOpen((o) => ({ ...o, [kind]: !o[kind] })); };
    return (
      <div className={cx("relative", !isOpen && list.length > 0 && "mb-3")} data-testid={`group-${kind}`} style={{ "--tint": kind === "income" ? "var(--income)" : "var(--expense)", "--accent": kind === "income" ? "var(--income)" : "var(--expense)" } as CSSProperties}>
        {!isOpen && list.length > 0 && (
          <>
            <div className="absolute left-2 right-2 -bottom-1.5 h-4 glass opacity-70" aria-hidden />
            {list.length > 1 && <div className="absolute left-4 right-4 -bottom-3 h-4 glass opacity-40" aria-hidden />}
          </>
        )}
        <div className="glass relative">
          <div className="flex items-center gap-3 px-4 py-3">
            <button type="button" className="flex items-center gap-3 flex-1 min-w-0 text-left" onClick={toggle} aria-expanded={isOpen} data-testid={`toggle-${kind}`}>
              <Ring segments={list.map((r) => ({ share: total > 0 ? r.monthly / total : 0, hue: r.hue }))} size={36} width={5} />
              <span className="min-w-0 flex-1">
                <span className="block font-medium leading-tight">{title}</span>
                <span className="block text-xs text-muted">{list.length === 0 ? `Nothing yet` : `${list.length} item${list.length === 1 ? "" : "s"}${list.some((r) => !isOn(r.item)) ? ` · ${list.filter((r) => !isOn(r.item)).length} off` : ""}`}</span>
              </span>
              <span className={cx("tnum text-right leading-tight", kind === "income" ? "text-[color:var(--income)]" : "text-[color:var(--expense)]")}>
                <span className="block font-medium">{fmtMoney(total, code, { compact: true })}</span>
                <span className="block text-xs text-muted">a month</span>
              </span>
            </button>
            <IconButton size="sm" label={`Add ${kind}`} onClick={() => startNew(undefined, kind)} data-testid={`add-${kind}`}><Plus size={16} /></IconButton>
            <IconButton size="sm" label={isOpen ? "Collapse" : "Expand"} onClick={toggle}>
              <ChevronDown size={16} className={cx("transition-transform", isOpen && "rotate-180")} />
            </IconButton>
          </div>
          {isOpen && (list.length > 0 || adding) && (
            <ul className="border-t border-[color:var(--glass-line)]">
              {adding && <li className="border-b border-[color:var(--glass-line)]"><ItemEditor /></li>}
              {list.map((r) => {
                const share = total > 0 ? r.monthly / total : 0;
                const s = r.item.schedule;
                const on = isOn(r.item);
                if (editingId === r.item.id) return <li key={r.item.id} className="border-t border-[color:var(--glass-line)] first:border-t-0"><ItemEditor /></li>;
                return (
                  <li key={r.item.id}>
                    <div data-testid="item-row"
                      className={cx("group w-full grid grid-cols-[12px_minmax(0,1fr)_auto_6.5rem_auto_auto] items-center gap-3 pl-4 pr-3 h-10 text-left glass-row border-t border-[color:var(--glass-line)] first:border-t-0", !on && "opacity-60")}
                      onMouseEnter={() => setHover(r.item.id)} onMouseLeave={() => setHover(null)}>
                      <Swatch hue={r.hue} className={cx(!on && "opacity-40")} />
                      <span className={cx("truncate text-[13px] font-medium", !on && "line-through decoration-muted/60")}>{r.item.name}</span>
                      <span className="text-xs text-muted truncate">{on ? scheduleLabel(s) : "Off"}</span>
                      <span className={cx("tnum text-[13px] text-right", kind === "income" && on && "text-[color:var(--income)]", !on && "text-muted")}>{fmtMoney(r.item.amount, code, { compact: true })}</span>
                      <IconButton size="sm" label={`Edit ${r.item.name}`} onClick={() => startEdit(r.item.id)} data-testid="item-edit" className="text-muted hover:text-ink"><Pencil size={14} /></IconButton>
                      <Switch size="sm" on={on} onChange={(v) => setItemEnabled(r.item.id, v)} label={on ? `Switch off ${r.item.name}` : `Switch on ${r.item.name}`} data-testid="item-switch" />
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </div>
    );
  };

  return (
    <div className="sheet p-3 flex flex-col gap-3" data-testid="item-list">
      {empty && <p className="text-sm text-muted px-1">Nothing in this budget yet. Add what comes in and what goes out; the square on the right fills in as you type.</p>}
      <Group kind="income" title="Income" list={incomeRows} total={incomeM} />
      <Group kind="expense" title="Expenses" list={expenseRows} total={expenseM} />
    </div>
  );
}
