import { useMemo, useRef, useState } from "react";
import { Plus } from "lucide-react";
import { type PeriodActuals, type PeriodProjection, type Project, diffPeriods, parseMoneyInput, periodLabel, periodOf, planVsActual, runway, todayISO } from "@walletdefrag/domain";
import { LOCALE, fmtMoney } from "../lib/format";
import { useSize } from "../lib/useSize";
import { BlockGrid } from "./BlockGrid";
import { FlowView } from "./FlowView";
import { DRAFT_ID } from "../store/draft";
import { useEffectiveProject, useEffectiveTransactions, useStore } from "../store/useStore";
import { Button, MoneyInput, Segmented, cx } from "./ui";
import { minorToText } from "../store/draft";
import { BudgetSquare } from "./BudgetSquare";

export function Summary({ proj, code, compact, actual }: { proj: PeriodProjection; code: string; compact?: boolean; actual?: PeriodActuals | null }) {
  const short = proj.surplus < 0;
  const Stat = ({ label, value, tone }: { label: string; value: number; tone?: "pos" | "neg" }) => (
    <div className="flex flex-col items-end">
      <span className="text-[11px] uppercase tracking-wider text-muted">{label}</span>
      <span className={cx("tnum font-semibold", compact ? "text-sm" : "text-lg", tone === "pos" && "text-pos", tone === "neg" && "text-neg")}>{fmtMoney(value, code, { compact })}</span>
    </div>
  );
  return (
    <div className="flex flex-col items-end gap-1">
      <div className={cx("flex", compact ? "gap-4" : "gap-6")} data-testid="summary">
        <Stat label="In" value={proj.income} />
        <Stat label="Out" value={proj.expense} />
        <Stat label={short ? "Short" : "Free"} value={Math.abs(proj.surplus)} tone={short ? "neg" : "pos"} />
      </div>
      {actual && actual.count > 0 && (
        <p className="text-xs text-muted tnum" data-testid="summary-actual">
          So far: in {fmtMoney(actual.income, code, { compact: true })} · out {fmtMoney(actual.expense, code, { compact: true })}
          {actual.expense > proj.expense && proj.expense > 0 && <span className="text-neg"> · over plan</span>}
        </p>
      )}
    </div>
  );
}

/** "Starting with R X · runs out Apr 2027": the lump-sum runway, with the figure editable in place. */
export function RunwayLine({ project }: { project: Project }) {
  const setStartingBalance = useStore((s) => s.setStartingBalance);
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState("");
  const now = periodOf(todayISO());
  const opening = project.startingBalance ?? 0;
  const rw = useMemo(() => runway(project, opening, now, 120), [project, opening, now]);
  const code = project.currency;
  const commit = () => { const v = parseMoneyInput(text, code); if (v !== null) setStartingBalance(v); setEditing(false); };
  let verdict: { text: string; tone: "pos" | "neg" | "muted" };
  if (rw.runsOutAt) verdict = rw.monthsLeft === 0 ? { text: "short from this month", tone: "neg" } : { text: `runs out ${periodLabel(rw.runsOutAt, LOCALE)} · ${rw.monthsLeft} month${rw.monthsLeft === 1 ? "" : "s"}`, tone: "neg" };
  else if (rw.averageNet > 0) verdict = { text: `grows ${fmtMoney(rw.averageNet, code, { compact: true })} a month`, tone: "pos" };
  else if (rw.averageNet < 0) verdict = { text: "lasts 10+ years", tone: "muted" };
  else verdict = { text: "holds steady", tone: "muted" };
  return (
    <div className="flex items-center gap-2 text-sm whitespace-nowrap" data-testid="runway">
      <span className="text-muted">Starting with</span>
      {editing ? (
        <MoneyInput autoFocus className="!h-[30px] w-40 text-[13px]" currency={code} value={text} onChange={setText}
          onBlur={commit} onKeyDown={(e) => { if (e.key === "Enter") commit(); if (e.key === "Escape") setEditing(false); }} data-testid="starting-balance-input" />
      ) : (
        <button type="button" className="ctl ctl-sm ctl-ghost tnum font-medium -mx-1" onClick={() => { setText(minorToText(opening, code)); setEditing(true); }} data-testid="starting-balance" title="Change the starting balance">
          {fmtMoney(opening, code, { compact: true })}
        </button>
      )}
      <span className="text-muted">·</span>
      <span className={cx("tnum", verdict.tone === "pos" && "text-pos", verdict.tone === "neg" && "text-neg", verdict.tone === "muted" && "text-muted")} data-testid="runway-verdict">{verdict.text}</span>
    </div>
  );
}

export function BudgetView() {
  const project = useEffectiveProject();
  const period = useStore((s) => s.period);
  const view = useStore((s) => s.view);
  const setView = useStore((s) => s.setView);
  const style = useStore((s) => s.style);
  const setStyle = useStore((s) => s.setStyle);
  const startEdit = useStore((s) => s.startEdit);
  const startNew = useStore((s) => s.startNew);
  const draft = useStore((s) => s.draft);
  const hoverItemId = useStore((s) => s.hoverItemId);
  const ref = useRef<HTMLDivElement>(null);
  const { width, height } = useSize(ref);
  const size = Math.max(0, Math.min(width, height));
  const txns = useEffectiveTransactions();
  const pva = useMemo(() => (project ? planVsActual(project, txns, period) : null), [project, txns, period]);
  // What the selected month starts with: the balance at the end of the month before, from today's starting balance.
  const opening = useMemo(() => {
    if (!project) return null;
    const now = periodOf(todayISO());
    if (period < now) return null;
    const months = diffPeriods(now, period);
    if (months === 0) return project.startingBalance ?? 0;
    const rw = runway(project, project.startingBalance ?? 0, now, months);
    return rw.points[months - 1]?.balance ?? null;
  }, [project, period]);
  const proj = pva?.plan ?? null;
  if (!project || !proj || !pva) return null;
  const empty = style === "square" && view === "income" ? proj.income === 0 : proj.expense === 0 && proj.income === 0;
  const hint = style === "grid" ? "The grid is this month's income in 100 cells. Spending claims cells in its category's colour; hollow cells are free."
    : style === "flow" ? "Left: where the money comes from. Right: where it goes, and what is left over."
    : view === "expense" ? "The square is this month's income. Blocks are what goes out; the dashed block is what is left." : view === "income" ? "The square is this month's income, by source." : "Top: where the month's money comes from. Bottom: where it goes, with what is left.";
  const highlightId = draft ? draft.id ?? DRAFT_ID : hoverItemId;

  return (
    <div className="h-full flex flex-col items-center gap-4 min-h-0">
      {/* Header and controls share the square's column, so nothing drifts to the pane's edge. */}
      <div className={cx("flex flex-col gap-3 shrink-0 w-full", style !== "flow" && "max-w-[640px]")}>
      <div className="flex items-start justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold tracking-tight" data-testid="period-title">{periodLabel(period, LOCALE, "long")}</h1>
          <p className="text-sm text-muted">{project.name}</p>
        </div>
        <Summary proj={proj} code={project.currency} actual={pva.actual} />
      </div>
      <RunwayLine project={project} />
      <div className="flex items-center gap-3">
        <Segmented size="sm" value={style} onChange={setStyle} options={[{ value: "square", label: "Square" }, { value: "grid", label: "Grid" }, { value: "flow", label: "Flow" }]} />
        {style === "square" && <Segmented size="sm" value={view} onChange={setView} options={[{ value: "expense", label: "Spending" }, { value: "income", label: "Income" }, { value: "both", label: "Both" }]} />}
        <p className="text-xs text-muted min-w-0 flex-1 line-clamp-2">{hint}</p>
      </div>
      </div>
      <div ref={ref} className="flex-1 min-h-0 w-full grid place-items-center">
        {empty ? (
          <div className="grid place-items-center rounded-[8px] border border-dashed border-border" style={{ width: size, height: size }}>
            <div className="text-center flex flex-col items-center gap-3 px-6">
              <p className="text-muted text-sm max-w-xs">{view === "income" ? "No income lands in this month yet." : "No income or spending lands in this month yet."}</p>
              <Button onClick={() => startNew(undefined, view === "income" ? "income" : "expense")} data-testid="empty-add"><Plus size={14} />Add {view === "income" ? "an income" : "an expense"}</Button>
            </div>
          </div>
        ) : style === "grid" ? (
          <BlockGrid project={project} proj={proj} actuals={pva} width={size} height={size} highlightId={highlightId} onPick={startEdit} />
        ) : style === "flow" ? (
          <FlowView project={project} proj={proj} actuals={pva} width={Math.max(0, width - 8)} height={Math.max(0, height - 8)} highlightId={highlightId} onPick={startEdit} opening={opening} />
        ) : (
          <BudgetSquare project={project} proj={proj} view={view} size={size} highlightId={highlightId} onPick={startEdit} actuals={pva} />
        )}
      </div>
    </div>
  );
}
