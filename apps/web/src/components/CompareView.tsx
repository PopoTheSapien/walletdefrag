import { useMemo, useRef, useState } from "react";
import { Copy } from "lucide-react";
import { type PeriodKey, compareProjects, periodLabel, planVsActual, projectPeriod, sortBy, toggleSort, type CompareRow, type PeriodProjection, type PlanVsActual, type Project, type SortSpec } from "@walletdefrag/domain";
import { LOCALE, fmtMoney } from "../lib/format";
import { useSize } from "../lib/useSize";
import type { View } from "../lib/treemap";
import { DRAFT_ID } from "../store/draft";
import { useEffectiveProject, useEffectiveTransactions, useProject, useStore } from "../store/useStore";
import { Segmented, Select, SortHeader, cx } from "./ui";
import { BudgetSquare, SQUARE_PAD } from "./BudgetSquare";
import { Summary } from "./BudgetView";

type Col = "name" | "kind" | "a" | "b" | "delta";
const DUP = "__dup__";

export function CompareView() {
  const a = useEffectiveProject();
  const projects = useStore((s) => s.projects);
  const compareId = useStore((s) => s.compareId);
  const setCompareId = useStore((s) => s.setCompareId);
  const duplicateProject = useStore((s) => s.duplicateProject);
  const period = useStore((s) => s.period);
  const view = useStore((s) => s.view);
  const setView = useStore((s) => s.setView);
  const startEdit = useStore((s) => s.startEdit);
  const draft = useStore((s) => s.draft);
  const b = useProject(compareId);
  const [sort, setSort] = useState<SortSpec<Col>>({ key: "delta", dir: "desc" });
  const ref = useRef<HTMLDivElement>(null);
  const { width, height } = useSize(ref);
  const txns = useEffectiveTransactions();
  const pvaA = useMemo(() => (a ? planVsActual(a, txns, period) : null), [a, txns, period]);
  const pa = pvaA?.plan ?? null;
  const pb = useMemo(() => (b ? projectPeriod(b, period) : null), [b, period]);
  const cmp = useMemo(() => (a && b ? compareProjects(a, b, period) : null), [a, b, period]);
  if (!a || !pa) return null;

  const others = projects.filter((p) => p.id !== a.id);
  const options = [
    ...others.map((p) => ({ value: p.id, label: p.name, hint: p.currency })),
    { value: DUP, label: <span className="flex items-center gap-2 text-accent"><Copy size={14} />Duplicate “{a.name}” as a what-if</span> },
  ];
  const onPick = (v: string) => {
    if (v === DUP) setCompareId(duplicateProject(a.id, `${a.name} (what-if)`));
    else setCompareId(v);
  };
  const box = Math.max(0, Math.min(width / 2 - 16 - SQUARE_PAD.x, height - 64 - SQUARE_PAD.top - SQUARE_PAD.bottom));
  const totalOf = (p: PeriodProjection) => (view === "expense" ? Math.max(p.income, p.expense) : view === "income" ? p.income : p.income + Math.max(p.income, p.expense));
  const maxT = Math.max(totalOf(pa), pb ? totalOf(pb) : 0, 1);
  const sizeFor = (p: PeriodProjection) => Math.round(box * Math.sqrt(totalOf(p) / maxT));
  const rows = cmp ? sortBy(cmp.categories, (r) => (sort.key === "a" ? r.a : sort.key === "b" ? r.b : sort.key === "delta" ? r.delta : sort.key === "kind" ? r.kind : r.name), sort.dir) : [];
  const H = (key: Col, label: string, align: "left" | "right" = "left") => (
    <SortHeader label={label} active={sort.key === key} dir={sort.dir} onClick={() => setSort((s) => toggleSort(s, key))} align={align} />
  );

  return (
    <div className="h-full flex flex-col gap-4 min-h-0" data-testid="compare-view">
      <div className="flex items-center gap-3 flex-wrap">
        <h1 className="text-xl font-semibold tracking-tight">{periodLabel(period, LOCALE, "long")}</h1>
        <Segmented size="sm" value={view} onChange={setView} options={[{ value: "expense", label: "Spending" }, { value: "income", label: "Income" }, { value: "both", label: "Both" }]} />
        <div className="flex-1" />
        <span className="text-sm text-muted">Compare with</span>
        <Select value={compareId} options={options} onChange={onPick} placeholder="Pick a budget" className="w-72" />
      </div>
      {b && b.currency !== a.currency && <p className="text-xs text-neg">These budgets use different currencies ({a.currency} and {b.currency}); figures are shown as they are, not converted.</p>}
      <div ref={ref} className="flex-1 min-h-0 grid grid-cols-2 gap-8">
        <Column project={a} proj={pa} size={pa ? sizeFor(pa) : 0} box={box} view={view} period={period} highlightId={draft ? draft.id ?? DRAFT_ID : null} onPick={startEdit} actuals={pvaA} />
        {b && pb ? (
          <Column project={b} proj={pb} size={sizeFor(pb)} box={box} view={view} period={period} />
        ) : (
          <div className="grid place-items-center text-center text-sm text-muted px-8">
            Pick a second budget above, or duplicate this one and change a few things to see what moves.
          </div>
        )}
      </div>
      {cmp && b && (
        <div className="card max-h-[38%] overflow-auto shrink-0">
          <table className="list" data-testid="compare-table">
            <thead><tr>{H("name", "Category")}{H("kind", "Type")}{H("a", a.name, "right")}{H("b", b.name, "right")}{H("delta", "Change", "right")}</tr></thead>
            <tbody>
              <TotalRow label="In" d={cmp.income} code={a.currency} />
              <TotalRow label="Out" d={cmp.expense} code={a.currency} invert />
              <TotalRow label={cmp.surplus.b < 0 || cmp.surplus.a < 0 ? "Free / short" : "Free"} d={cmp.surplus} code={a.currency} />
              {rows.map((r: CompareRow) => (
                <tr key={`${r.kind}:${r.name}`}>
                  <td>{r.name}</td>
                  <td className="text-muted">{r.kind === "income" ? "In" : "Out"}</td>
                  <td className="text-right tnum">{fmtMoney(r.a, a.currency)}</td>
                  <td className="text-right tnum">{fmtMoney(r.b, a.currency)}</td>
                  <td className={cx("text-right tnum", tone(r.delta, r.kind === "expense"))}>{r.delta === 0 ? "—" : fmtMoney(r.delta, a.currency, { sign: true })}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

function tone(delta: number, invert: boolean): string {
  if (delta === 0) return "text-muted";
  const good = invert ? delta < 0 : delta > 0;
  return good ? "text-pos" : "text-neg";
}

function TotalRow({ label, d, code, invert }: { label: string; d: { a: number; b: number; delta: number }; code: string; invert?: boolean }) {
  return (
    <tr className="font-medium">
      <td>{label}</td>
      <td />
      <td className="text-right tnum">{fmtMoney(d.a, code)}</td>
      <td className="text-right tnum">{fmtMoney(d.b, code)}</td>
      <td className={cx("text-right tnum", tone(d.delta, !!invert))}>{d.delta === 0 ? "—" : fmtMoney(d.delta, code, { sign: true })}</td>
    </tr>
  );
}

function Column({ project, proj, size, box, view, period, highlightId, onPick, actuals }: {
  project: Project; proj: PeriodProjection; size: number; box: number; view: View; period: PeriodKey; highlightId?: string | null; onPick?: (id: string) => void; actuals?: PlanVsActual | null;
}) {
  return (
    <div className="flex flex-col gap-3 min-h-0">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0"><p className="font-medium truncate">{project.name}</p><p className="text-xs text-muted tracking-wider">{project.currency}</p></div>
        <Summary proj={proj} code={project.currency} compact actual={actuals?.actual} />
      </div>
      <div className="flex-1 min-h-0 grid place-items-center">
        <div className="grid place-items-center" style={{ width: box + SQUARE_PAD.x, height: box + SQUARE_PAD.top + SQUARE_PAD.bottom }}>
          {size > 8 && (proj.income > 0 || proj.expense > 0) ? (
            <BudgetSquare project={project} proj={proj} view={view} size={size} period={period} highlightId={highlightId} onPick={onPick} actuals={actuals} />
          ) : (
            <div className="text-xs text-muted">Nothing this month</div>
          )}
        </div>
      </div>
    </div>
  );
}
