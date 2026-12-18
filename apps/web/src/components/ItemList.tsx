import { useState } from "react";
import { Plus } from "lucide-react";
import { frequencyLabel, monthlyEquivalent, sortBy, toggleSort, type Item, type SortSpec } from "@walletdefrag/domain";
import { fmtDate, fmtMoney } from "../lib/format";
import { useActiveProject, useStore } from "../store/useStore";
import { Button, SortHeader, cx } from "./ui";
import { QuickAdd } from "./QuickAdd";
import { Swatch } from "./ItemForm";

type Col = "name" | "category" | "frequency" | "amount" | "start" | "end";

interface Row { item: Item; category: string; hue: number; monthly: number }

const SHORT_FREQ: Record<string, string> = { once: "Once", weekly: "Week", fortnightly: "2 weeks", monthly: "Month", quarterly: "Quarter", yearly: "Year" };
const shortFreq = (f: string) => SHORT_FREQ[f] ?? frequencyLabel(f as never);

export function ItemList() {
  const project = useActiveProject();
  const startEdit = useStore((s) => s.startEdit);
  const startNew = useStore((s) => s.startNew);
  const editingId = useStore((s) => s.editingId);
  const setHover = useStore((s) => s.setHover);
  const [sort, setSort] = useState<SortSpec<Col>>({ key: "name", dir: "asc" });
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
    switch (sort.key) {
      case "name": return r.item.name;
      case "category": return r.category;
      case "frequency": return frequencyLabel(r.item.schedule.frequency);
      case "amount": return r.item.kind === "income" ? r.item.amount : -r.item.amount;
      case "start": return r.item.schedule.start;
      case "end": return r.item.schedule.end;
    }
  };
  const sorted = sortBy(rows, get, sort.dir);
  const incomeM = rows.filter((r) => r.item.kind === "income").reduce((t, r) => t + r.monthly, 0);
  const expenseM = rows.filter((r) => r.item.kind === "expense").reduce((t, r) => t + r.monthly, 0);
  const H = (key: Col, label: string, align: "left" | "right" = "left") => (
    <SortHeader label={label} active={sort.key === key} dir={sort.dir} onClick={() => setSort((s) => toggleSort(s, key))} align={align} />
  );

  return (
    <div className="flex flex-col">
      <div className="px-4 pb-3 flex items-center gap-2 flex-wrap">
        <span className="text-xs text-muted shrink-0">Quick add</span>
        <QuickAdd />
      </div>
      <table className="list" data-testid="item-list">
        <thead>
          <tr>
            {H("name", "Name")}{H("category", "Category")}{H("frequency", "Every")}
            {H("amount", "Amount", "right")}{H("start", "Starts")}{H("end", "Ends")}
          </tr>
        </thead>
        <tbody>
          {sorted.map((r) => (
            <tr key={r.item.id} className={cx("row", editingId === r.item.id && "is-selected")} onClick={() => startEdit(r.item.id)}
              onMouseEnter={() => setHover(r.item.id)} onMouseLeave={() => setHover(null)} data-testid="item-row">
              <td className="max-w-[170px]"><span className="flex items-center gap-2 min-w-0"><Swatch hue={r.hue} /><span className="truncate">{r.item.name}</span></span></td>
              <td className="text-muted">{r.category}</td>
              <td className="text-muted">{shortFreq(r.item.schedule.frequency)}</td>
              <td className={cx("text-right tnum", r.item.kind === "income" && "text-pos")}>{fmtMoney(r.item.kind === "income" ? r.item.amount : -r.item.amount, code, { compact: true, sign: true })}</td>
              <td className="text-muted tnum">{fmtDate(r.item.schedule.start)}</td>
              <td className="text-muted tnum">{r.item.schedule.end ? fmtDate(r.item.schedule.end) : "Ongoing"}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <div className="px-4 py-3 border-t border-border flex items-center gap-4 text-xs text-muted">
        <span>Per month</span>
        <span className="tnum">In <strong className="text-ink font-medium">{fmtMoney(incomeM, code, { compact: true })}</strong></span>
        <span className="tnum">Out <strong className="text-ink font-medium">{fmtMoney(expenseM, code, { compact: true })}</strong></span>
        <span className={cx("tnum", incomeM - expenseM < 0 ? "text-neg" : "text-pos")}>{fmtMoney(incomeM - expenseM, code, { compact: true, sign: true })}</span>
        <div className="flex-1" />
        <Button size="sm" onClick={() => startNew()} data-testid="add-item"><Plus size={14} />Add</Button>
      </div>
    </div>
  );
}
