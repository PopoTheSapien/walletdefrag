import { useState } from "react";
import { ArrowDown, ArrowUp, ChevronDown, Plus } from "lucide-react";
import { frequencyLabel, monthlyEquivalent, sortBy, type Item, type Kind, type SortDir } from "@walletdefrag/domain";
import { fmtDate, fmtMoney } from "../lib/format";
import { useActiveProject, useStore } from "../store/useStore";
import { Button, IconButton, Select, cx } from "./ui";
import { QuickAdd } from "./QuickAdd";

type SortKey = "amount" | "name" | "category" | "frequency" | "start" | "end";
const SORT_OPTIONS: { value: SortKey; label: string }[] = [
  { value: "amount", label: "Amount" }, { value: "name", label: "Name" }, { value: "category", label: "Category" },
  { value: "frequency", label: "Frequency" }, { value: "start", label: "Starts" }, { value: "end", label: "Ends" },
];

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

export function ItemList() {
  const project = useActiveProject();
  const startEdit = useStore((s) => s.startEdit);
  const startNew = useStore((s) => s.startNew);
  const editingId = useStore((s) => s.editingId);
  const setHover = useStore((s) => s.setHover);
  const [sortKey, setSortKey] = useState<SortKey>("amount");
  const [dir, setDir] = useState<SortDir>("desc");
  const [open, setOpen] = useState<Record<Kind, boolean>>({ income: true, expense: true });
  if (!project) return null;

  if (project.items.length === 0) {
    return (
      <div className="p-4 flex flex-col gap-3">
        <div className="card p-4 flex flex-col gap-3">
          <p className="font-medium">Nothing in this budget yet</p>
          <p className="text-sm text-muted">Add what comes in and what goes out. The square on the right fills in as you type.</p>
          <QuickAdd />
          <Button variant="primary" onClick={() => startNew()} className="self-start" data-testid="add-item"><Plus size={14} />Add an item</Button>
        </div>
      </div>
    );
  }

  const code = project.currency;
  const rows: Row[] = project.items.map((item) => {
    const c = project.categories.find((x) => x.id === item.categoryId);
    return { item, category: c?.name ?? "—", hue: c?.hue ?? 230, monthly: monthlyEquivalent(item.amount, item.schedule.frequency) };
  });
  const get = (r: Row): string | number | null => {
    switch (sortKey) {
      case "amount": return r.monthly;
      case "name": return r.item.name;
      case "category": return r.category;
      case "frequency": return frequencyLabel(r.item.schedule.frequency);
      case "start": return r.item.schedule.start;
      case "end": return r.item.schedule.end;
    }
  };
  const group = (kind: Kind) => sortBy(rows.filter((r) => r.item.kind === kind), get, dir);
  const incomeRows = group("income"), expenseRows = group("expense");
  const incomeM = incomeRows.reduce((t, r) => t + r.monthly, 0);
  const expenseM = expenseRows.reduce((t, r) => t + r.monthly, 0);

  const Group = ({ kind, title, list, total }: { kind: Kind; title: string; list: Row[]; total: number }) => {
    const isOpen = open[kind];
    return (
      <div className={cx("relative", !isOpen && list.length > 0 && "mb-3")} data-testid={`group-${kind}`}>
        {!isOpen && list.length > 0 && (
          <>
            <div className="absolute left-2 right-2 -bottom-1.5 h-4 card opacity-70" aria-hidden />
            {list.length > 1 && <div className="absolute left-4 right-4 -bottom-3 h-4 card opacity-40" aria-hidden />}
          </>
        )}
        <div className="card relative">
          <div className="flex items-center gap-3 p-3">
            <button type="button" className="flex items-center gap-3 flex-1 min-w-0 text-left" onClick={() => setOpen((o) => ({ ...o, [kind]: !o[kind] }))} aria-expanded={isOpen} data-testid={`toggle-${kind}`}>
              <Ring segments={list.map((r) => ({ share: total > 0 ? r.monthly / total : 0, hue: r.hue }))} />
              <span className="min-w-0">
                <span className="block font-medium">{title}</span>
                <span className="block text-xs text-muted tnum">{list.length === 0 ? `No ${title.toLowerCase()} yet` : `${list.length} item${list.length === 1 ? "" : "s"} · ${fmtMoney(total, code, { compact: true })} a month`}</span>
              </span>
            </button>
            <IconButton size="sm" label={`Add ${kind}`} onClick={() => startNew(undefined, kind)} data-testid={`add-${kind}`}><Plus size={16} /></IconButton>
            <IconButton size="sm" label={isOpen ? "Collapse" : "Expand"} onClick={() => setOpen((o) => ({ ...o, [kind]: !o[kind] }))}>
              <ChevronDown size={16} className={cx("transition-transform", isOpen && "rotate-180")} />
            </IconButton>
          </div>
          {isOpen && list.length > 0 && (
            <ul className="border-t border-border">
              {list.map((r) => {
                const share = total > 0 ? r.monthly / total : 0;
                const s = r.item.schedule;
                return (
                  <li key={r.item.id}>
                    <button type="button" data-testid="item-row"
                      className={cx("w-full flex items-center gap-3 px-3 py-2.5 text-left hover:bg-surface-2 border-t border-border first:border-t-0", editingId === r.item.id && "bg-[color-mix(in_oklch,var(--accent)_10%,var(--surface))]")}
                      onClick={() => startEdit(r.item.id)} onMouseEnter={() => setHover(r.item.id)} onMouseLeave={() => setHover(null)}>
                      <Ring size={24} width={4} segments={[{ share, hue: r.hue }]} />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-[13px] font-medium">{r.item.name}</span>
                        <span className="block truncate text-xs text-muted">{r.category} · {frequencyLabel(s.frequency)} · from {fmtDate(s.start)}{s.end ? ` to ${fmtDate(s.end)}` : ""}</span>
                      </span>
                      <span className="text-right shrink-0">
                        <span className={cx("block tnum text-[13px]", kind === "income" && "text-pos")}>{fmtMoney(r.item.amount, code, { compact: true })}</span>
                        <span className="block text-xs text-muted tnum">{s.frequency === "monthly" ? `${Math.round(share * 100)}%` : `${fmtMoney(r.monthly, code, { compact: true })}/mo · ${Math.round(share * 100)}%`}</span>
                      </span>
                    </button>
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
    <div className="px-4 pb-4 flex flex-col gap-3" data-testid="item-list">
      <div className="flex items-center gap-2 flex-wrap">
        <span className="text-xs text-muted shrink-0">Quick add</span>
        <QuickAdd />
      </div>
      <div className="flex items-center gap-2 justify-end">
        <span className="text-xs text-muted">Sort by</span>
        <Select size="sm" value={sortKey} options={SORT_OPTIONS} onChange={setSortKey} className="w-32" />
        <IconButton size="sm" label={dir === "asc" ? "Ascending; switch to descending" : "Descending; switch to ascending"} onClick={() => setDir((d) => (d === "asc" ? "desc" : "asc"))} data-testid="sort-dir">
          {dir === "asc" ? <ArrowUp size={14} /> : <ArrowDown size={14} />}
        </IconButton>
      </div>
      <Group kind="income" title="Income" list={incomeRows} total={incomeM} />
      <Group kind="expense" title="Expenses" list={expenseRows} total={expenseM} />
      <div className="pt-1 flex items-center gap-4 text-xs text-muted">
        <span>Per month</span>
        <span className="tnum">In <strong className="text-ink font-medium">{fmtMoney(incomeM, code, { compact: true })}</strong></span>
        <span className="tnum">Out <strong className="text-ink font-medium">{fmtMoney(expenseM, code, { compact: true })}</strong></span>
        <span className={cx("tnum", incomeM - expenseM < 0 ? "text-neg" : "text-pos")}>{fmtMoney(incomeM - expenseM, code, { compact: true, sign: true })}</span>
      </div>
    </div>
  );
}
