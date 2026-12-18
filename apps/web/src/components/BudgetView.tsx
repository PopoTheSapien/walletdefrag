import { useMemo, useRef } from "react";
import { Plus } from "lucide-react";
import { type PeriodActuals, type PeriodProjection, periodLabel, planVsActual } from "@walletdefrag/domain";
import { LOCALE, fmtMoney } from "../lib/format";
import { useSize } from "../lib/useSize";
import { DRAFT_ID } from "../store/draft";
import { useEffectiveProject, useEffectiveTransactions, useStore } from "../store/useStore";
import { Button, Segmented, cx } from "./ui";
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

export function BudgetView() {
  const project = useEffectiveProject();
  const period = useStore((s) => s.period);
  const view = useStore((s) => s.view);
  const setView = useStore((s) => s.setView);
  const startEdit = useStore((s) => s.startEdit);
  const startNew = useStore((s) => s.startNew);
  const draft = useStore((s) => s.draft);
  const hoverItemId = useStore((s) => s.hoverItemId);
  const ref = useRef<HTMLDivElement>(null);
  const { width, height } = useSize(ref);
  const size = Math.max(0, Math.min(width, height));
  const txns = useEffectiveTransactions();
  const pva = useMemo(() => (project ? planVsActual(project, txns, period) : null), [project, txns, period]);
  const proj = pva?.plan ?? null;
  if (!project || !proj || !pva) return null;
  const empty = view === "expense" ? proj.expense === 0 && proj.income === 0 : proj.income === 0;
  const highlightId = draft ? draft.id ?? DRAFT_ID : hoverItemId;

  return (
    <div className="h-full flex flex-col gap-4 min-h-0">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold tracking-tight" data-testid="period-title">{periodLabel(period, LOCALE, "long")}</h1>
          <p className="text-sm text-muted">{project.name}</p>
        </div>
        <Summary proj={proj} code={project.currency} actual={pva.actual} />
      </div>
      <div className="flex items-center justify-between">
        <Segmented size="sm" value={view} onChange={setView} options={[{ value: "expense", label: "Spending" }, { value: "income", label: "Income" }]} />
        <p className="text-xs text-muted">{view === "expense" ? "The square is this month's income. Blocks are what goes out; the dashed block is what is left." : "The square is this month's income, by source."}</p>
      </div>
      <div ref={ref} className="flex-1 min-h-0 grid place-items-center">
        {empty ? (
          <div className="grid place-items-center rounded-[8px] border border-dashed border-border" style={{ width: size, height: size }}>
            <div className="text-center flex flex-col items-center gap-3 px-6">
              <p className="text-muted text-sm max-w-xs">{view === "expense" ? "No income or spending lands in this month yet." : "No income lands in this month yet."}</p>
              <Button onClick={() => startNew(undefined, view)} data-testid="empty-add"><Plus size={14} />Add {view === "expense" ? "an expense" : "an income"}</Button>
            </div>
          </div>
        ) : (
          <BudgetSquare project={project} proj={proj} view={view} size={size} highlightId={highlightId} onPick={startEdit} actuals={pva} />
        )}
      </div>
    </div>
  );
}
