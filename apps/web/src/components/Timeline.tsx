import { useMemo, useRef } from "react";
import { useSize } from "../lib/useSize";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { addPeriods, defaultHorizon, diffPeriods, monthLabel, periodLabel, periodOf, periodParts, periodRange, projectPeriod, runway, todayISO } from "@walletdefrag/domain";
import { LOCALE, fmtMoney } from "../lib/format";
import { useEffectiveProject, useStore } from "../store/useStore";
import { Button, IconButton, cx } from "./ui";

const MAX_S = 52, MIN_S = 36, GAP = 6;

/** The sketch's filmstrip: one small square per month, solid for months that have happened,
 *  dashed for projections. No scrolling: squares shrink to fit, and past a minimum only a
 *  window of months around the selected one is shown. Click or drag to scrub; arrow keys step. */
export function Timeline() {
  const project = useEffectiveProject();
  const period = useStore((s) => s.period);
  const setPeriod = useStore((s) => s.setPeriod);
  const txns = useStore((s) => s.transactions);
  const today = todayISO();
  const now = periodOf(today);
  const horizon = useMemo(() => (project ? defaultHorizon(project, today) : { from: addPeriods(now, -3), to: addPeriods(now, 24) }), [project, today, now]);
  const periods = useMemo(() => periodRange(horizon.from, horizon.to), [horizon]);
  const stripRef = useRef<HTMLDivElement>(null);
  const { width } = useSize(stripRef);
  const fitAll = width > 0 ? Math.floor((width - 8 + GAP) / (MIN_S + GAP)) : periods.length;
  const idxAll = Math.max(0, periods.indexOf(period));
  // The window only moves when the selected month leaves it, so clicking a square does not shift the strip.
  const startRef = useRef(0);
  const shown = useMemo(() => {
    if (fitAll >= periods.length || width === 0) { startRef.current = 0; return periods; }
    const maxStart = periods.length - fitAll;
    let start = Math.min(startRef.current, maxStart);
    if (idxAll < start + 1 || idxAll > start + fitAll - 2) start = Math.max(0, Math.min(maxStart, idxAll - Math.floor(fitAll / 2)));
    startRef.current = start;
    return periods.slice(start, start + fitAll);
  }, [periods, fitAll, idxAll, width]);
  const S = width > 0 ? Math.max(MIN_S, Math.min(MAX_S, Math.floor((width - 8 - GAP * (shown.length - 1)) / shown.length))) : MAX_S;
  const minis = useMemo(() => (project ? shown.map((p) => ({ p, proj: projectPeriod(project, p) })) : []), [project, shown]);
  const rw = useMemo(() => (project ? runway(project, project.startingBalance ?? 0, now, Math.max(1, diffPeriods(now, horizon.to) + 1)) : null), [project, now, horizon]);
  const withActuals = useMemo(() => new Set(txns.map((t) => periodOf(t.date))), [txns]);
  if (!project) return null;

  const idx = idxAll;
  const sel = minis.find((m) => m.p === period);
  const code = project.currency;
  const balance = rw?.points.find((p) => p.period === period)?.balance;

  return (
    <div className="shrink-0 border-t border-border glass-bar px-4 py-2 flex items-center gap-3 justify-center" data-testid="timeline">
      <div className="flex items-center gap-3 w-full max-w-[760px]">
      <div className="flex items-center gap-0.5 shrink-0">
        <IconButton label="Previous month" onClick={() => setPeriod(addPeriods(period, -1))} data-testid="prev-period"><ChevronLeft size={18} /></IconButton>
        <IconButton label="Next month" onClick={() => setPeriod(addPeriods(period, 1))} data-testid="next-period"><ChevronRight size={18} /></IconButton>
        <Button size="sm" variant="ghost" onClick={() => setPeriod(now)}>Today</Button>
      </div>
      <div ref={stripRef} className="flex-1 min-w-0 overflow-hidden select-none outline-none focus-visible:ring-2 ring-accent rounded-[8px]" tabIndex={0} role="slider"
        aria-valuemin={0} aria-valuemax={periods.length - 1} aria-valuenow={idx} aria-valuetext={periodLabel(period, LOCALE, "long")}
        onKeyDown={(e) => { if (e.key === "ArrowLeft") { e.preventDefault(); setPeriod(addPeriods(period, -1)); } if (e.key === "ArrowRight") { e.preventDefault(); setPeriod(addPeriods(period, 1)); } }}
        data-testid="filmstrip">
        <div className="flex items-start justify-between px-1 py-1" style={{ gap: GAP }}>
          {minis.map(({ p, proj }) => {
            const { m, y } = periodParts(p);
            const future = p > now;
            const selected = p === period;
            const runsOut = rw?.runsOutAt === p;
            const inner = S - 2;
            const empty = proj.income === 0 && proj.expense === 0;
            const spentShare = proj.income > 0 ? Math.min(1, proj.expense / proj.income) : proj.expense > 0 ? 1 : 0;
            const deficit = proj.surplus < 0;
            const spentH = Math.round(inner * spentShare);
            return (
              <button key={p} type="button" data-period={p} data-testid="mini-square" aria-pressed={selected}
                className={cx("flex flex-col items-center gap-1 shrink-0 rounded-[6px] p-0.5 transition-opacity", future && !selected && "opacity-75 hover:opacity-100")}
                onClick={() => setPeriod(p)} onPointerEnter={(e) => { if (e.buttons & 1) setPeriod(p); }} onPointerDown={() => setPeriod(p)}>
                <svg width={S} height={S} className="block">
                  <rect x={0.75} y={0.75} width={S - 1.5} height={S - 1.5} rx={4} fill="var(--surface)"
                    stroke={selected ? "var(--accent)" : runsOut ? "var(--neg)" : "var(--border)"} strokeWidth={selected || runsOut ? 2 : 1}
                    strokeDasharray={future && !selected && !runsOut ? "3 2" : undefined} />
                  <g transform="translate(1,1)" opacity={future ? 0.85 : 1}>
                    {!empty && spentH < inner && <rect x={0} y={0} width={inner} height={inner - spentH} rx={3} fill="var(--pos)" opacity={0.45} />}
                    {!empty && spentH > 0 && <rect x={0} y={inner - spentH} width={inner} height={spentH} rx={3} fill={deficit ? "var(--neg)" : "var(--ink)"} opacity={deficit ? 0.55 : 0.3} />}
                    {deficit && <rect x={0} y={0} width={inner} height={3} fill="var(--neg)" />}
                  </g>
                </svg>
                <span className="flex items-center gap-1 h-3">
                  <span className={cx("text-[10px] tnum leading-none", m === 1 ? "text-ink font-semibold" : "text-muted", selected && "text-accent font-semibold")}>{m === 1 ? y : S < 34 ? monthLabel(p, LOCALE).slice(0, 1) : monthLabel(p, LOCALE)}</span>
                  {p === now && <span className="w-1.5 h-1.5 rounded-full bg-accent" title="This month" />}
                  {withActuals.has(p) && p !== now && <span className="w-1.5 h-1.5 rounded-full bg-ink opacity-60" title="Has transactions" />}
                </span>
              </button>
            );
          })}
        </div>
      </div>
      <div className="w-48 text-right shrink-0">
        <div className="text-xs text-muted">{periodLabel(period, LOCALE)}</div>
        {sel && <div className={cx("tnum font-semibold leading-tight", sel.proj.surplus < 0 ? "text-neg" : "text-pos")} data-testid="period-surplus">{fmtMoney(sel.proj.surplus, code, { sign: true })}</div>}
        {balance !== undefined && <div className={cx("text-xs tnum", balance < 0 ? "text-neg" : "text-muted")} data-testid="period-balance">balance {fmtMoney(balance, code, { compact: true })}</div>}
        <div className="mt-1 flex items-center justify-end gap-2 text-[10px] text-muted leading-none" aria-hidden>
          <span className="inline-flex items-center gap-1"><i className="inline-block w-2 h-2 rounded-[2px] bg-ink opacity-30" />spent</span>
          <span className="inline-flex items-center gap-1"><i className="inline-block w-2 h-2 rounded-[2px] bg-pos opacity-45" />left</span>
          <span className="inline-flex items-center gap-1"><i className="inline-block w-2 h-2 rounded-[2px] border border-dashed border-muted" />projected</span>
        </div>
      </div>
      </div>
    </div>
  );
}
