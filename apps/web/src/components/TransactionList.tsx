import { useMemo, useState } from "react";
import { Plus, Upload, X } from "lucide-react";
import { periodOf, sortBy, toggleSort, type SortSpec, type Transaction } from "@walletdefrag/domain";
import { fmtDate, fmtMoney } from "../lib/format";
import { useActiveProject, useStore } from "../store/useStore";
import { Button, Segmented, SortHeader, cx } from "./ui";
import { Swatch } from "./ItemForm";

type Col = "date" | "payee" | "category" | "account" | "amount";

export function TransactionList() {
  const project = useActiveProject();
  const transactions = useStore((s) => s.transactions);
  const period = useStore((s) => s.period);
  const scope = useStore((s) => s.txnScope);
  const setScope = useStore((s) => s.setTxnScope);
  const startNewTxn = useStore((s) => s.startNewTxn);
  const startEditTxn = useStore((s) => s.startEditTxn);
  const setActualsPanel = useStore((s) => s.setActualsPanel);
  const editingId = useStore((s) => s.editingTxnId);
  const lastImport = useStore((s) => s.lastImport);
  const [sort, setSort] = useState<SortSpec<Col>>({ key: "date", dir: "desc" });
  const rows = useMemo(() => (scope === "period" ? transactions.filter((t) => periodOf(t.date) === period) : transactions), [transactions, scope, period]);
  if (!project) return null;
  const code = project.currency;
  const catOf = (t: Transaction) => project.categories.find((c) => c.id === t.categoryId);
  const accOf = (t: Transaction) => project.accounts.find((a) => a.id === t.accountId)?.name ?? "—";
  const sorted = sortBy(rows, (t) => {
    switch (sort.key) {
      case "date": return t.date;
      case "payee": return t.payee;
      case "category": return catOf(t)?.name ?? "";
      case "account": return accOf(t);
      case "amount": return t.amount;
    }
  }, sort.dir);
  const H = (key: Col, label: string, align: "left" | "right" = "left") => (
    <SortHeader label={label} active={sort.key === key} dir={sort.dir} onClick={() => setSort((s) => toggleSort(s, key))} align={align} />
  );
  const inSum = rows.filter((t) => t.amount > 0).reduce((s, t) => s + t.amount, 0);
  const outSum = rows.filter((t) => t.amount < 0).reduce((s, t) => s - t.amount, 0);
  const unc = rows.filter((t) => t.categoryId === null).length;

  if (transactions.length === 0) {
    return (
      <div className="p-4">
        <div className="card p-4 flex flex-col gap-3">
          <p className="font-medium">No transactions yet</p>
          <p className="text-sm text-muted">Add what actually happened, or import a bank statement (CSV, OFX or QIF). The plan's blocks fill up as the money moves.</p>
          <div className="flex gap-2">
            <Button variant="primary" onClick={startNewTxn} data-testid="txn-add"><Plus size={14} />Add a transaction</Button>
            <Button onClick={() => setActualsPanel("import")} data-testid="txn-import"><Upload size={14} />Import a statement</Button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-col">
      {lastImport && (
        <div className="mx-4 mb-3 px-3 py-2 card flex items-center gap-2 text-sm" data-testid="import-result">
          <span>Imported <strong>{lastImport.added}</strong>{lastImport.duplicates > 0 && <>, skipped {lastImport.duplicates} already there</>}{lastImport.added > 0 && <>; {lastImport.categorised} categorised automatically</>}.</span>
          <div className="flex-1" />
          <button type="button" className="text-muted hover:text-ink" onClick={() => useStore.setState({ lastImport: null })} aria-label="Dismiss"><X size={14} /></button>
        </div>
      )}
      <div className="px-4 pb-3 flex items-center gap-2">
        <Segmented size="sm" value={scope} onChange={setScope} options={[{ value: "period", label: "This month" }, { value: "all", label: "All" }]} />
        {unc > 0 && <span className="text-xs text-muted">{unc} to categorise</span>}
        <div className="flex-1" />
        <Button size="sm" onClick={startNewTxn} data-testid="txn-add"><Plus size={14} />Add</Button>
        <Button size="sm" onClick={() => setActualsPanel("import")} data-testid="txn-import"><Upload size={14} />Import</Button>
      </div>
      {rows.length === 0 ? (
        <p className="px-4 py-6 text-sm text-muted text-center">Nothing in this month. Switch to All, or scrub the timeline.</p>
      ) : (
        <table className="list" data-testid="txn-list">
          <thead><tr>{H("date", "Date")}{H("payee", "Payee")}{H("category", "Category")}{H("account", "Account")}{H("amount", "Amount", "right")}</tr></thead>
          <tbody>
            {sorted.map((t) => {
              const c = catOf(t);
              return (
                <tr key={t.id} className={cx("row", editingId === t.id && "is-selected")} onClick={() => startEditTxn(t.id)} data-testid="txn-row">
                  <td className="text-muted tnum">{fmtDate(t.date)}</td>
                  <td className="max-w-[160px]"><span className="block truncate" title={t.memo ? `${t.payee} — ${t.memo}` : t.payee}>{t.payee}</span></td>
                  <td>{c ? <span className="flex items-center gap-2"><Swatch hue={c.hue} />{c.name}</span> : <span className="text-accent">Set category</span>}</td>
                  <td className="text-muted">{accOf(t)}</td>
                  <td className={cx("text-right tnum", t.amount > 0 && "text-pos", t.status === "pending" && "opacity-60")}>{fmtMoney(t.amount, code, { sign: true })}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
      <div className="px-4 py-3 border-t border-border flex items-center gap-4 text-xs text-muted">
        <span className="tnum">{rows.length} shown</span>
        <span className="tnum">In <strong className="text-ink font-medium">{fmtMoney(inSum, code, { compact: true })}</strong></span>
        <span className="tnum">Out <strong className="text-ink font-medium">{fmtMoney(outSum, code, { compact: true })}</strong></span>
        <span className={cx("tnum", inSum - outSum < 0 ? "text-neg" : "text-pos")}>{fmtMoney(inSum - outSum, code, { compact: true, sign: true })}</span>
      </div>
    </div>
  );
}
