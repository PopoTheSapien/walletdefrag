import { useMemo, useRef, useState } from "react";
import { useSize } from "../lib/useSize";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { addPeriods, defaultHorizon, diffPeriods, monthLabel, periodLabel, periodOf, periodParts, periodRange, projectPeriod, runway, todayISO } from "@walletdefrag/domain";
import { LOCALE, fmtMoney } from "../lib/format";
import { useEffectiveProject, useStore } from "../store/useStore";
import { Button, IconButton, cx } from "./ui";

const BAR_H = 44, LABEL_H = 16, GAP = 3;

/** The view finder: every month of the plan as a column across the full width. Each column is the month's
 *  income; the grey part is spent, the green on top is left, a red cap is a deficit. The line across is the
 *  running balance. The frame is the month on screen: click or drag it, or use the arrow keys. */
export function Timeline() {
  const project = useEffectiveProject();
  const period = useStore((s) => s.period);
  const setPeriod = useStore((s) => s.setPeriod);
  const txns = useStore((s) => s.transactions);
  const flowWindow = useStore((s) => s.flowWindow);
  const today = todayISO();
  const now = periodOf(today);
  const horizon = useMemo(() => (project ? defaultHorizon(project, today) : { from: addPeriods(now, -3), to: addPeriods(now, 24) }), [project, today, now]);
  const periods = useMemo(() => periodRange(horizon.from, horizon.to), [horizon]);
  const stripRef = useRef<HTMLDivElement>(null);
  const [peek, setPeek] = useState<string | null>(null);
  const { width } = useSize(stripRef);
  const cols = useMemo(() => (project ? periods.map((p) => ({ p, proj: projectPeriod(project, p) })) : []), [project, periods]);
  const rw = useMemo(() => (project ? runway(project, project.startingBalance ?? 0, now, Math.max(1, diffPeriods(now, horizon.to) + 1)) : null), [project, now, horizon]);
  const withActuals = useMemo(() => new Set(txns.map((t) => periodOf(t.date))), [txns]);
  if (!project) return null;

  const n = periods.length;
  const colW = width > 0 ? Math.max(8, (width - GAP * (n - 1)) / n) : 24;
  const idx = Math.max(0, periods.indexOf(period));
  const shownPeriod = peek ?? period;
  const sel = cols.find((c) => c.p === shownPeriod);
  const code = project.currency;
  const balance = rw?.points.find((p) => p.period === shownPeriod)?.balance;
  const showMonths = colW >= 20;

  // Balance line, scaled to the bar area.
  const balances = periods.map((p) => rw?.points.find((x) => x.period === p)?.balance ?? null);
  const known = balances.filter((b): b is number => b !== null);
  const bMin = Math.min(0, ...known), bMax = Math.max(0, ...known);
  const by = (b: number) => (bMax === bMin ? BAR_H / 2 : BAR_H - ((b - bMin) / (bMax - bMin)) * (BAR_H - 6) - 3);
  const cx0 = (i: number) => i * (colW + GAP) + colW / 2;
  const linePts = balances.map((b, i) => (b === null ? null : `${cx0(i)},${by(b)}`)).filter(Boolean).join(" ");
  const zeroY = known.length ? by(0) : null;
  const fromX = (clientX: number) => {
    const el = stripRef.current; if (!el) return null;
    const r = el.getBoundingClientRect();
    const i = Math.max(0, Math.min(n - 1, Math.floor((clientX - r.left) / (colW + GAP))));
    return periods[i] ?? null;
  };

  return (
    <div className="shrink-0 border-t border-border glass-bar px-4 pt-1.5 pb-2 flex flex-col gap-1" data-testid="timeline">
      <div className="flex items-center gap-3">
        <div className="flex items-center gap-0.5 shrink-0 -ml-1">
          <IconButton size="sm" label="Previous month" onClick={() => setPeriod(addPeriods(period, -1))} data-testid="prev-period"><ChevronLeft size={16} /></IconButton>
          <IconButton size="sm" label="Next month" onClick={() => setPeriod(addPeriods(period, 1))} data-testid="next-period"><ChevronRight size={16} /></IconButton>
          <Button size="sm" variant="ghost" onClick={() => setPeriod(now)}>Today</Button>
        </div>
        <div className={cx("flex items-baseline gap-3 text-xs tnum min-w-0 truncate", peek && peek !== period && "opacity-80")}>
          <span className="font-medium text-ink">{periodLabel(shownPeriod, LOCALE)}</span>
          {sel && <span className="text-muted">in {fmtMoney(sel.proj.income, code, { compact: true })} · out {fmtMoney(sel.proj.expense, code, { compact: true })}</span>}
          {sel && <span className={cx("font-semibold", sel.proj.surplus < 0 ? "text-neg" : "text-pos")} data-testid="period-surplus">{fmtMoney(sel.proj.surplus, code, { sign: true })}</span>}
          {balance !== undefined && <span className={cx(balance < 0 ? "text-neg" : "text-muted")} data-testid="period-balance">balance {fmtMoney(balance, code, { compact: true })}{rw?.runsOutAt && shownPeriod >= rw.runsOutAt && <span className="text-neg"> · out of money</span>}</span>}
        </div>
        <div className="flex-1" />
        <div className="flex items-center gap-2 text-[10px] text-muted leading-none shrink-0" aria-hidden>
          <span className="inline-flex items-center gap-1"><i className="inline-block w-2 h-2 rounded-[2px] bg-ink opacity-30" />spent</span>
          <span className="inline-flex items-center gap-1"><i className="inline-block w-2 h-2 rounded-[2px] bg-pos opacity-45" />left</span>
          <span className="inline-flex items-center gap-1"><i className="inline-block w-2 h-2 rounded-[2px] bg-neg opacity-60" />short</span>
          <span className="inline-flex items-center gap-1"><i className="inline-block w-3 h-0.5 bg-accent" />balance</span>
        </div>
      </div>
      <div ref={stripRef} className="flex-1 min-w-0 select-none outline-none focus-visible:ring-2 ring-accent rounded-[8px] touch-none" tabIndex={0} role="slider"
        aria-valuemin={0} aria-valuemax={n - 1} aria-valuenow={idx} aria-valuetext={periodLabel(period, LOCALE, "long")}
        onKeyDown={(e) => { if (e.key === "ArrowLeft") { e.preventDefault(); setPeriod(addPeriods(period, -1)); } if (e.key === "ArrowRight") { e.preventDefault(); setPeriod(addPeriods(period, 1)); } }}
        onPointerDown={(e) => { const p = fromX(e.clientX); if (p) setPeriod(p); e.currentTarget.setPointerCapture(e.pointerId); }}
        onPointerMove={(e) => { const p = fromX(e.clientX); setPeek(p); if (e.buttons & 1 && p && p !== period) setPeriod(p); }}
        onPointerLeave={() => setPeek(null)}
        data-testid="filmstrip">
        <svg width={Math.max(0, width)} height={BAR_H + LABEL_H + 4} className={cx("block overflow-visible", flowWindow && "mt-3")}>
          {cols.map(({ p, proj }, i) => {
            const x = i * (colW + GAP);
            const future = p > now;
            const selected = p === period;
            const runsOut = rw?.runsOutAt === p;
            const empty = proj.income === 0 && proj.expense === 0;
            const spentShare = proj.income > 0 ? Math.min(1, proj.expense / proj.income) : proj.expense > 0 ? 1 : 0;
            const deficit = proj.surplus < 0;
            const spentH = Math.round(BAR_H * spentShare);
            const { m, y } = periodParts(p);
            const showYear = m === 1 || i === 0;
            return (
              <g key={p} data-testid="mini-square" data-period={p} aria-pressed={selected} role="button" style={{ cursor: "pointer" }} opacity={future && !selected ? 0.8 : 1}>
                <rect x={x} y={0} width={colW} height={BAR_H} rx={3} fill="var(--surface)" fillOpacity={0.5} stroke="var(--border)" strokeDasharray={future ? "3 2" : undefined} />
                {!empty && spentH < BAR_H && <rect x={x} y={0} width={colW} height={BAR_H - spentH} rx={3} fill="var(--pos)" opacity={0.45} />}
                {!empty && spentH > 0 && <rect x={x} y={BAR_H - spentH} width={colW} height={spentH} rx={3} fill={deficit ? "var(--neg)" : "var(--ink)"} opacity={deficit ? 0.5 : 0.28} />}
                {deficit && <rect x={x} y={0} width={colW} height={3} fill="var(--neg)" />}
                {runsOut && <rect x={x + 0.5} y={0.5} width={colW - 1} height={BAR_H - 1} rx={3} fill="none" stroke="var(--neg)" strokeWidth={2} />}
                {(showYear || showMonths) && (
                  <text x={x + colW / 2} y={BAR_H + 12} textAnchor="middle" fontSize={10} fontWeight={showYear || selected ? 600 : 400}
                    className={cx("tnum", selected ? "fill-[color:var(--accent)]" : showYear ? "fill-[color:var(--ink)]" : "fill-[color:var(--muted)]")}>
                    {showYear ? y : colW >= 34 ? monthLabel(p, LOCALE) : monthLabel(p, LOCALE).slice(0, 1)}
                  </text>
                )}
                {p === now && <circle cx={x + colW / 2} cy={BAR_H + LABEL_H + 1} r={2} fill="var(--accent)" />}
                {withActuals.has(p) && p !== now && <circle cx={x + colW / 2} cy={BAR_H + LABEL_H + 1} r={2} fill="var(--ink)" opacity={0.5} />}
              </g>
            );
          })}
          {zeroY !== null && bMin < 0 && <line x1={0} x2={width} y1={zeroY} y2={zeroY} stroke="var(--neg)" strokeDasharray="2 3" opacity={0.6} />}
          {linePts && <polyline points={linePts} fill="none" stroke="var(--accent)" strokeWidth={1.75} strokeLinejoin="round" strokeLinecap="round" opacity={0.9} />}
          {/* What the flow view shows right now. */}
          {flowWindow && (() => {
            const a = periods.indexOf(flowWindow.from), b = periods.indexOf(flowWindow.to);
            if (a < 0 || b < 0) return null;
            const x = a * (colW + GAP) - 4, w = (b - a + 1) * (colW + GAP) - GAP + 8;
            return (
              <g data-testid="flow-window" style={{ transition: "all 180ms cubic-bezier(.2,0,0,1)" }}>
                <rect x={x} y={-5} width={w} height={BAR_H + 10} rx={6} fill="var(--accent)" opacity={0.08} />
                <rect x={x} y={-5} width={w} height={BAR_H + 10} rx={6} fill="none" stroke="var(--accent)" strokeOpacity={0.45} strokeDasharray="4 3" />
                <text x={x + w / 2} y={-8} textAnchor="middle" fontSize={9} className="fill-[color:var(--accent)]" fontWeight={600}>on screen</text>
              </g>
            );
          })()}
          {/* The frame: the month on screen. */}
          <rect x={idx * (colW + GAP) - 2} y={-2} width={colW + 4} height={BAR_H + 4} rx={4} fill="none" stroke="var(--accent)" strokeWidth={2} style={{ transition: "x 180ms cubic-bezier(.2,0,0,1)" }} />
        </svg>
      </div>
    </div>
  );
}
