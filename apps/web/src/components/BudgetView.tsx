import { useMemo, useRef } from "react";
import { Plus } from "lucide-react";
import { type PeriodActuals, type PeriodProjection, defaultHorizon, periodRange, planVsActual, todayISO } from "@walletdefrag/domain";
import { fmtMoney } from "../lib/format";
import { useSize } from "../lib/useSize";
import { FlowView } from "./FlowView";
import { DRAFT_ID } from "../store/draft";
import { useEffectiveProject, useEffectiveTransactions, useStore } from "../store/useStore";
import { Button, cx } from "./ui";
import { BudgetSquare, SQUARE_PAD } from "./BudgetSquare";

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

export function BudgetView({ coverLeft = 0 }: { coverLeft?: number }) {
  const project = useEffectiveProject();
  const period = useStore((s) => s.period);
  const view = useStore((s) => s.view);
  const setView = useStore((s) => s.setView);
  const style = useStore((s) => s.style);
  const startEdit = useStore((s) => s.startEdit);
  const startNew = useStore((s) => s.startNew);
  const draft = useStore((s) => s.draft);
  const hoverItemId = useStore((s) => s.hoverItemId);
  const ref = useRef<HTMLDivElement>(null);
  const { width, height } = useSize(ref);
  const size = Math.max(0, Math.min(width - SQUARE_PAD.x, height - SQUARE_PAD.top - SQUARE_PAD.bottom));
  const txns = useEffectiveTransactions();
  const pva = useMemo(() => (project ? planVsActual(project, txns, period) : null), [project, txns, period]);
  const setPeriod = useStore((s) => s.setPeriod);
  const flowPeriods = useMemo(() => { if (!project) return []; const h = defaultHorizon(project, todayISO(), txns.map((t) => t.date)); return periodRange(h.from, h.to); }, [project, txns]);
  const proj = pva?.plan ?? null;
  if (!project || !proj || !pva) return null;
  // The flow shows every month, so it only empties when the plan has no items at all.
  const empty = style === "flow" ? project.items.length === 0 : view === "income" ? proj.income === 0 : proj.expense === 0 && proj.income === 0;
  const highlightId = draft ? draft.id ?? DRAFT_ID : hoverItemId;

  return (
    <div className="h-full flex flex-col items-center min-h-0">
      <div ref={ref} className="flex-1 min-h-0 w-full grid place-items-center">
        {empty ? (
          <div className="grid place-items-center rounded-[8px] border border-dashed border-border" style={{ width: size, height: size }}>
            <div className="text-center flex flex-col items-center gap-3 px-6">
              <p className="text-muted text-sm max-w-xs">{view === "income" ? "No income lands in this month yet." : "No income or spending lands in this month yet."}</p>
              <Button onClick={() => startNew(undefined, view === "income" ? "income" : "expense")} data-testid="empty-add"><Plus size={14} />Add {view === "income" ? "an income" : "an expense"}</Button>
            </div>
          </div>
        ) : style === "flow" ? (
          <FlowView project={project} txns={txns} periods={flowPeriods} period={period} onPickPeriod={setPeriod} width={Math.max(0, width)} height={Math.max(0, height)} coverLeft={coverLeft} highlightId={highlightId} onPick={startEdit} />
        ) : (
          <BudgetSquare project={project} proj={proj} view={view} size={size} period={period} highlightId={highlightId} onPick={startEdit} actuals={pva} onViewChange={setView} />
        )}
      </div>
    </div>
  );
}
