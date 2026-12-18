import { useMemo, useRef, useState } from "react";
import { useSize } from "../lib/useSize";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { type Project, addPeriods, defaultHorizon, diffPeriods, monthLabel, parseMoneyInput, periodLabel, periodOf, periodParts, periodRange, planVsActual, projectPeriod, runway, todayISO } from "@walletdefrag/domain";
import { LOCALE, fmtMoney } from "../lib/format";
import { minorToText } from "../store/draft";
import { useEffectiveProject, useEffectiveTransactions, useStore } from "../store/useStore";
import { Button, IconButton, MoneyInput, cx } from "./ui";

interface Part { id: string; value: number; hue: number }

/** One bar cut into its streams, first stream on top like the flow, all in the flow's tones. Each stream takes its
 *  plain share of the bar. */
function Stack({ id, x, top, w, h, rx, parts }: { id: string; x: number; top: number; w: number; h: number; rx: number; parts: Part[] }) {
  if (h <= 0 || parts.length === 0) return null;
  const total = parts.reduce((a, b) => a + b.value, 0);
  let y = top;
  return (
    <g clipPath={`url(#tl-${id})`}>
      <clipPath id={`tl-${id}`}><rect x={x} y={top} width={w} height={h} rx={rx} /></clipPath>
      {parts.map((pt, k) => {
        const ph = (h * pt.value) / total, y0 = y; y += ph;
        return <rect key={pt.id} x={x} y={y0} width={w} height={Math.max(0, ph - (k < parts.length - 1 && ph > 3 ? 1 : 0))} fill={`oklch(var(--flow-l) var(--flow-c) ${pt.hue})`} style={{ transition: "y 200ms, height 200ms" }} />;
      })}
    </g>
  );
}

const CHART_H = 76, LABEL_H = 18, GAP = 10, TOP = 16, PAIR_GAP = 1;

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
    <div className="flex items-center gap-2 text-xs whitespace-nowrap" data-testid="runway">
      <span className="text-muted">Start</span>
      {editing ? (
        <MoneyInput autoFocus className="!h-[26px] w-36 text-[12px]" currency={code} value={text} onChange={setText}
          onBlur={commit} onKeyDown={(e) => { if (e.key === "Enter") commit(); if (e.key === "Escape") setEditing(false); }} data-testid="starting-balance-input" />
      ) : (
        <button type="button" className="ctl ctl-sm ctl-ghost tnum font-medium -mx-1 !h-[26px]" onClick={() => { setText(minorToText(opening, code)); setEditing(true); }} data-testid="starting-balance" title="Change the starting balance">
          {fmtMoney(opening, code, { compact: true })}
        </button>
      )}
      <span className="text-muted">·</span>
      <span className={cx("tnum font-medium", verdict.tone === "pos" && "text-pos", verdict.tone === "neg" && "text-neg", verdict.tone === "muted" && "text-muted")} data-testid="runway-verdict">{verdict.text}</span>
    </div>
  );
}

/** The view finder: every month of the plan as a column across the full width. Income rises from the middle
 *  line, spending drops below it, and the running balance runs across.
 *  The frame is the month on screen: click or drag it, or use the arrow keys. One line of figures above it. */
export function Timeline() {
  const project = useEffectiveProject();
  const period = useStore((s) => s.period);
  const setPeriod = useStore((s) => s.setPeriod);
  const txns = useEffectiveTransactions();
  const flowWindow = useStore((s) => s.flowWindow);
  const today = todayISO();
  const now = periodOf(today);
  const horizon = useMemo(() => (project ? defaultHorizon(project, today, txns.map((t) => t.date)) : { from: now, to: addPeriods(now, 24) }), [project, today, now, txns]);
  const periods = useMemo(() => periodRange(horizon.from, horizon.to), [horizon]);
  const stripRef = useRef<HTMLDivElement>(null);
  const [peek, setPeek] = useState<string | null>(null);
  const { width } = useSize(stripRef);
  const cols = useMemo(() => (project ? periods.map((p) => ({ p, proj: projectPeriod(project, p) })) : []), [project, periods]);
  // What each bar is made of, in the flow's streams, order and colours: income by item, spending by category.
  const makeup = useMemo(() => {
    if (!project) return new Map<string, { inc: Part[]; exp: Part[] }>();
    const hueOf = new Map(project.categories.map((c) => [c.id, c.hue]));
    const itemRank = new Map(project.items.map((i, k) => [i.id, k]));
    const catRank = new Map(project.categories.map((c, k) => [c.id, k]));
    return new Map(cols.map(({ p, proj }) => [p, {
      inc: proj.items.filter((i) => i.kind === "income" && i.amount > 0)
        .sort((a, b) => (itemRank.get(a.itemId) ?? 0) - (itemRank.get(b.itemId) ?? 0))
        .map((i) => ({ id: i.itemId, value: i.amount, hue: hueOf.get(i.categoryId) ?? 150 })),
      exp: proj.byCategory.filter((c) => c.kind === "expense" && c.amount > 0)
        .sort((a, b) => (catRank.get(a.categoryId) ?? 0) - (catRank.get(b.categoryId) ?? 0))
        .map((c) => ({ id: c.categoryId, value: c.amount, hue: hueOf.get(c.categoryId) ?? 40 })),
    }]));
  }, [project, cols]);
  const rw = useMemo(() => (project ? runway(project, project.startingBalance ?? 0, now, Math.max(1, diffPeriods(now, horizon.to) + 1)) : null), [project, now, horizon]);
  const withActuals = useMemo(() => new Set(txns.map((t) => periodOf(t.date))), [txns]);
  const shownPeriod = peek ?? period;
  const pva = useMemo(() => (project ? planVsActual(project, txns, shownPeriod) : null), [project, txns, shownPeriod]);
  if (!project) return null;

  const n = periods.length;
  const colW = width > 0 ? Math.max(8, (width - GAP * (n - 1)) / n) : 24;
  const idx = Math.max(0, periods.indexOf(period));
  const sel = cols.find((c) => c.p === shownPeriod);
  const code = project.currency;
  const balance = rw?.points.find((p) => p.period === shownPeriod)?.balance;

  // Linear scale, one for both bars, so heights compare honestly. The top sits a little above the typical month,
  // so one huge month (a bonus, a big one-off) does not flatten all the others; bars past it are cut with a break.
  const amounts = cols.flatMap((c) => [c.proj.income, c.proj.expense]).filter((v) => v > 0).sort((x, y) => x - y);
  const maxAll = amounts[amounts.length - 1] ?? 0;
  const typical = amounts[Math.floor((amounts.length - 1) * 0.9)] ?? 0;
  const cap = maxAll > typical * 1.6 ? typical * 1.25 : maxAll;
  const hOf = (v: number) => (cap > 0 ? CHART_H * Math.min(1, v / cap) : 0);
  const over = (v: number) => cap > 0 && v > cap;
  const barW = Math.max(1, (colW - PAIR_GAP) / 2);
  const baseY = TOP + CHART_H;
  const x0 = (i: number) => i * (colW + GAP);
  const cxOf = (i: number) => x0(i) + colW / 2;

  // Balance line on its own scale across the whole chart height.
  const balances = periods.map((p) => rw?.points.find((x) => x.period === p)?.balance ?? null);
  const known = balances.filter((b): b is number => b !== null);
  const bMin = Math.min(0, ...known), bMax = Math.max(0, ...known);
  const by = (b: number) => (bMax === bMin ? TOP + CHART_H / 2 : TOP + CHART_H - ((b - bMin) / (bMax - bMin)) * (CHART_H - 8) - 4);
  const pts = balances.map((b, i) => (b === null ? null : [cxOf(i), by(b)] as const)).filter((x): x is readonly [number, number] => x !== null);
  const linePts = pts.map(([x, y]) => `${x},${y}`).join(" ");
  const zeroY = known.length ? by(0) : null;
  const areaPts = pts.length && zeroY !== null ? `${pts[0]![0]},${zeroY} ${linePts} ${pts[pts.length - 1]![0]},${zeroY}` : null;
  const showMonths = colW >= 20;
  const fromX = (clientX: number) => {
    const el = stripRef.current; if (!el) return null;
    const r = el.getBoundingClientRect();
    const i = Math.max(0, Math.min(n - 1, Math.floor((clientX - r.left) / (colW + GAP))));
    return periods[i] ?? null;
  };
  const svgH = TOP + CHART_H + LABEL_H + 8;

  return (
    <div className="shrink-0 px-6 pt-3 pb-1 flex flex-col gap-1" data-testid="timeline">
      {/* The one line of figures: the month in view and the runway. */}
      <div className="flex items-center gap-x-2.5 gap-y-0 flex-wrap min-h-7">
        <div className="flex items-center gap-0.5 shrink-0 -ml-1">
          <IconButton size="sm" label="Previous month" onClick={() => setPeriod(addPeriods(period, -1))} data-testid="prev-period"><ChevronLeft size={16} /></IconButton>
          <IconButton size="sm" label="Next month" onClick={() => setPeriod(addPeriods(period, 1))} data-testid="next-period"><ChevronRight size={16} /></IconButton>
          {period !== now && <Button size="sm" variant="ghost" onClick={() => setPeriod(now)}>Today</Button>}
        </div>
        <div className={cx("flex items-baseline gap-3 text-xs tnum whitespace-nowrap", peek && peek !== period && "opacity-80")}>
          <span className="font-semibold text-ink text-sm" data-testid="period-title">{periodLabel(shownPeriod, LOCALE)}</span>
          {sel && (
            <span className="text-muted" data-testid="summary">
              in <span className="text-ink">{fmtMoney(sel.proj.income, code, { compact: true })}</span> · out <span className="text-ink">{fmtMoney(sel.proj.expense, code, { compact: true })}</span> ·{" "}
              <span className={cx("font-semibold", sel.proj.surplus < 0 ? "text-neg" : "text-pos")} data-testid="period-surplus">{sel.proj.surplus < 0 ? "short" : "free"} {fmtMoney(Math.abs(sel.proj.surplus), code, { compact: true })}</span>
            </span>
          )}
          {balance !== undefined && <span className={cx(balance < 0 ? "text-neg" : "text-muted")} data-testid="period-balance">balance <span className={balance < 0 ? "" : "text-ink"}>{fmtMoney(balance, code, { compact: true })}</span></span>}
          {pva && pva.actual.count > 0 && (
            <span className="text-muted" data-testid="summary-actual">
              so far out {fmtMoney(pva.actual.expense, code, { compact: true })}{pva.actual.expense > pva.plan.expense && pva.plan.expense > 0 && <span className="text-neg"> · over plan</span>}
            </span>
          )}
        </div>
        <div className="ml-auto"><RunwayLine project={project} /></div>
      </div>
      <div ref={stripRef} className="flex-1 min-w-0 select-none outline-none focus-visible:ring-2 ring-accent rounded-[8px] touch-none" tabIndex={0} role="slider"
        aria-valuemin={0} aria-valuemax={n - 1} aria-valuenow={idx} aria-valuetext={periodLabel(period, LOCALE, "long")}
        onKeyDown={(e) => { if (e.key === "ArrowLeft") { e.preventDefault(); setPeriod(addPeriods(period, -1)); } if (e.key === "ArrowRight") { e.preventDefault(); setPeriod(addPeriods(period, 1)); } }}
        onPointerDown={(e) => { const p = fromX(e.clientX); if (p) setPeriod(p); e.currentTarget.setPointerCapture(e.pointerId); }}
        onPointerMove={(e) => { const p = fromX(e.clientX); setPeek(p); if (e.buttons & 1 && p && p !== period) setPeriod(p); }}
        onPointerLeave={() => setPeek(null)}
        data-testid="filmstrip">
        <svg width={Math.max(0, width)} height={svgH} className="block overflow-visible">
          <defs>
            {zeroY !== null && <clipPath id="tl-below-zero"><rect x={0} y={zeroY} width={Math.max(0, width)} height={svgH} /></clipPath>}
          </defs>
          {/* The baseline both bars stand on. */}
          <line x1={0} x2={width} y1={baseY + 0.5} y2={baseY + 0.5} stroke="var(--border)" />
          {cols.map(({ p, proj }, i) => {
            const x = x0(i);
            const future = p > now;
            const selected = p === period;
            // Months the flow shows right now carry full colour; the rest stay quiet. Square view: all full.
            const lit = !flowWindow || (p >= flowWindow.from && p <= flowWindow.to);
            const peeked = p === shownPeriod && !selected;
            const runsOut = rw?.runsOutAt === p;
            const deficit = proj.surplus < 0;
            const { m, y } = periodParts(p);
            const showYear = m === 1 || i === 0;
            const inH = hOf(proj.income), outH = hOf(proj.expense);
            const yUp = baseY - inH, yDn = baseY - outH;
            const xOut = x + barW + PAIR_GAP;
            const rx = Math.min(3, barW / 2);
            return (
              <g key={p} data-testid="mini-square" data-period={p} aria-pressed={selected} role="button" style={{ cursor: "pointer" }} opacity={future && !selected ? 0.9 : 1}>
                {/* The whole column takes the click, not just the bars. */}
                <rect x={x - GAP / 2} y={TOP - 6} width={colW + GAP} height={CHART_H + LABEL_H + 12} fill="transparent" />
                {peeked && <rect x={x - 2} y={TOP - 4} width={colW + 4} height={CHART_H + 8} rx={6} fill="var(--accent)" opacity={0.06} />}
                <g opacity={lit ? 0.85 : 0.45} style={{ transition: "opacity 180ms" }}>
                  <Stack id={`in-${p}`} x={x} top={yUp} w={barW} h={inH} rx={rx} parts={makeup.get(p)?.inc ?? []} />
                  <Stack id={`out-${p}`} x={xOut} top={yDn} w={barW} h={outH} rx={rx} parts={makeup.get(p)?.exp ?? []} />
                </g>
                {deficit && !over(proj.expense) && <rect x={xOut} y={yDn - 4.5} width={barW} height={2.5} rx={1.25} fill="var(--neg)" opacity={0.7} />}
                {/* Past the top of the scale: a break across the bar says it runs on. */}
                {over(proj.income) && <path d={`M${x - 1},${TOP + 7} l${barW + 2},-3 v3 l${-barW - 2},3 z`} fill="var(--bg)" />}
                {over(proj.expense) && <path d={`M${xOut - 1},${TOP + 7} l${barW + 2},-3 v3 l${-barW - 2},3 z`} fill="var(--bg)" />}
                {runsOut && <rect x={x - 1} y={TOP - 3} width={colW + 2} height={CHART_H + 6} rx={6} fill="none" stroke="var(--neg)" strokeWidth={1.5} strokeDasharray="3 3" />}
                {(showYear || showMonths) && (
                  <text x={x + colW / 2} y={TOP + CHART_H + 14} textAnchor="middle" fontSize={10} fontWeight={showYear || selected ? 600 : 400}
                    className={cx("tnum", selected ? "fill-[color:var(--accent)]" : showYear ? "fill-[color:var(--ink)]" : "fill-[color:var(--muted)]")}>
                    {showYear ? y : colW >= 34 ? monthLabel(p, LOCALE) : monthLabel(p, LOCALE).slice(0, 1)}
                  </text>
                )}
                {p === now && <circle cx={x + colW / 2} cy={TOP + CHART_H + LABEL_H + 3} r={2} fill="var(--accent)" />}
                {withActuals.has(p) && p !== now && <circle cx={x + colW / 2} cy={TOP + CHART_H + LABEL_H + 3} r={2} fill="var(--ink)" opacity={0.5} />}
              </g>
            );
          })}
          {/* The running balance. */}
          {zeroY !== null && bMin < 0 && <line x1={0} x2={width} y1={zeroY} y2={zeroY} stroke="var(--neg)" strokeDasharray="2 3" opacity={0.6} className="pointer-events-none" />}
          {areaPts && <polygon points={areaPts} fill="var(--accent)" opacity={0.08} className="pointer-events-none" />}
          {linePts && <polyline points={linePts} fill="none" stroke="var(--accent)" strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" className="pointer-events-none" style={{ transition: "points 200ms" }} />}
          {linePts && bMin < 0 && <polyline points={linePts} fill="none" stroke="var(--neg)" strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" clipPath="url(#tl-below-zero)" className="pointer-events-none" />}
          {pts.map(([x, y], i) => (balances[periods.indexOf(shownPeriod)] !== null && cxOf(periods.indexOf(shownPeriod)) === x ? <circle key={i} cx={x} cy={y} r={3.5} fill="var(--bg)" stroke={(balance ?? 0) < 0 ? "var(--neg)" : "var(--accent)"} strokeWidth={2} className="pointer-events-none" /> : null))}
          {/* The frame: the month on screen. */}
          <rect x={x0(idx) - 3} y={TOP - 5} width={colW + 6} height={CHART_H + 10} rx={7} fill="none" stroke="var(--accent)" strokeWidth={2} className="pointer-events-none" style={{ transition: "x 180ms cubic-bezier(.2,0,0,1)" }} />
        </svg>
      </div>
    </div>
  );
}
