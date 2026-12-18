import { useMemo, useRef, useState } from "react";
import { useSize } from "../lib/useSize";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { type Project, addPeriods, defaultHorizon, diffPeriods, monthLabel, parseMoneyInput, periodLabel, periodOf, periodParts, periodRange, planVsActual, projectPeriod, runway, todayISO } from "@walletdefrag/domain";
import { LOCALE, fmtMoney } from "../lib/format";
import { minorToText } from "../store/draft";
import { useEffectiveProject, useEffectiveTransactions, useStore } from "../store/useStore";
import { Button, IconButton, MoneyInput, cx } from "./ui";

interface Part { id: string; value: number; hue: number }

/** A smooth path through the points that never overshoots them (monotone cubic, Fritsch–Carlson). */
function smoothPath(pts: readonly (readonly [number, number])[]): string | null {
  const n = pts.length;
  if (n === 0) return null;
  if (n === 1) return `M${pts[0]![0]},${pts[0]![1]}`;
  const dx: number[] = [], m: number[] = [];
  for (let i = 0; i < n - 1; i++) { dx.push(pts[i + 1]![0] - pts[i]![0]); m.push((pts[i + 1]![1] - pts[i]![1]) / (dx[i] || 1)); }
  const t: number[] = [m[0]!];
  for (let i = 1; i < n - 1; i++) t.push(m[i - 1]! * m[i]! <= 0 ? 0 : (3 * (dx[i - 1]! + dx[i]!)) / ((2 * dx[i]! + dx[i - 1]!) / m[i - 1]! + (dx[i]! + 2 * dx[i - 1]!) / m[i]!));
  t.push(m[n - 2]!);
  let d = `M${pts[0]![0]},${pts[0]![1]}`;
  for (let i = 0; i < n - 1; i++) {
    const [x0, y0] = pts[i]!, [x1, y1] = pts[i + 1]!, h = dx[i]! / 3;
    d += ` C${x0 + h},${y0 + t[i]! * h} ${x1 - h},${y1 - t[i + 1]! * h} ${x1},${y1}`;
  }
  return d;
}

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

type Tone = "ink" | "income" | "expense" | "pos" | "neg";
const TONE: Record<Tone, string> = { ink: "text-ink", income: "text-[color:var(--income)]", expense: "text-[color:var(--expense)]", pos: "text-pos", neg: "text-neg" };

/** A figure the way the cards show one: the amount first, a small label under it. */
function Figure({ value, label, tone = "ink", testId }: { value: string; label: string; tone?: Tone; testId?: string }) {
  return (
    <div className="flex flex-col items-start leading-tight tnum" data-testid={testId}>
      <span className={cx("text-[15px] font-semibold", TONE[tone])}>{value}</span>
      <span className="text-[11px] text-muted">{label}</span>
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
  let verdict: { value: string; label: string; tone: Tone };
  if (rw.runsOutAt) verdict = rw.monthsLeft === 0 ? { value: "now", label: "short from this month", tone: "neg" } : { value: periodLabel(rw.runsOutAt, LOCALE), label: `runs out · ${rw.monthsLeft} month${rw.monthsLeft === 1 ? "" : "s"}`, tone: "neg" };
  else if (rw.averageNet > 0) verdict = { value: fmtMoney(rw.averageNet, code, { compact: true }), label: "grows a month", tone: "pos" };
  else if (rw.averageNet < 0) verdict = { value: "10+ years", label: "lasts", tone: "ink" };
  else verdict = { value: "steady", label: "holds", tone: "ink" };
  return (
    <div className="flex items-center gap-x-6 whitespace-nowrap tnum" data-testid="runway">
      <div className="flex flex-col items-start leading-tight">
        {editing ? (
          <MoneyInput autoFocus className="!h-[30px] w-40 text-[14px]" currency={code} value={text} onChange={setText}
            onBlur={commit} onKeyDown={(e) => { if (e.key === "Enter") commit(); if (e.key === "Escape") setEditing(false); }} data-testid="starting-balance-input" />
        ) : (
          <button type="button" className="ctl ctl-sm ctl-ghost !text-[15px] !font-semibold -mx-2 !px-2 !h-[22px]" onClick={() => { setText(minorToText(opening, code)); setEditing(true); }} data-testid="starting-balance" title="Change the starting balance">
            {fmtMoney(opening, code, { compact: true })}
          </button>
        )}
        <span className="text-[11px] text-muted">start</span>
      </div>
      <div data-testid="runway-verdict"><Figure value={verdict.value} label={verdict.label} tone={verdict.tone} /></div>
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
  const curve = smoothPath(pts);
  const areaPath = curve && pts.length > 1 ? `${curve} L${pts[pts.length - 1]![0]},${TOP + CHART_H} L${pts[0]![0]},${TOP + CHART_H} Z` : null;
  // Below zero the wash fills only between the line and zero: the hole the plan digs.
  const debtPath = curve && pts.length > 1 && zeroY !== null ? `${curve} L${pts[pts.length - 1]![0]},${zeroY} L${pts[0]![0]},${zeroY} Z` : null;
  // Where the money first runs out: the point the line crosses zero.
  const crossing = (() => {
    if (zeroY === null || bMin >= 0) return null;
    for (let k = 1; k < pts.length; k++) {
      const [xa, ya] = pts[k - 1]!, [xb, yb] = pts[k]!;
      if (ya <= zeroY && yb > zeroY) return [xa + ((zeroY - ya) / (yb - ya)) * (xb - xa), zeroY] as const;
    }
    return pts[0]![1] > zeroY ? pts[0]! : null;
  })();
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
      {/* The figures for the month in view and the runway, on the same frosted sheet as the cards and in the
          cards' own pattern: the figure first, a small label under it. In and out wear the income and spending colours. */}
      <div className="sheet !rounded-[12px] flex items-center gap-x-6 gap-y-1 flex-wrap px-3 py-2">
        <div className="flex items-center gap-1 shrink-0">
          <IconButton size="sm" label="Previous month" onClick={() => setPeriod(addPeriods(period, -1))} data-testid="prev-period"><ChevronLeft size={16} /></IconButton>
          <span className="font-semibold text-ink text-base tnum min-w-[84px] text-center" data-testid="period-title">{periodLabel(shownPeriod, LOCALE)}</span>
          <IconButton size="sm" label="Next month" onClick={() => setPeriod(addPeriods(period, 1))} data-testid="next-period"><ChevronRight size={16} /></IconButton>
          {period !== now && <Button size="sm" variant="ghost" onClick={() => setPeriod(now)}>Today</Button>}
        </div>
        <div className={cx("flex items-center gap-x-6 tnum whitespace-nowrap", peek && peek !== period && "opacity-80")}>
          {sel && (
            <div className="flex items-center gap-x-6" data-testid="summary">
              <Figure value={fmtMoney(sel.proj.income, code, { compact: true })} label="in" tone="income" />
              <Figure value={fmtMoney(sel.proj.expense, code, { compact: true })} label="out" tone="expense" />
              <Figure value={fmtMoney(Math.abs(sel.proj.surplus), code, { compact: true })} label={sel.proj.surplus < 0 ? "short" : "free"} tone={sel.proj.surplus < 0 ? "neg" : "pos"} testId="period-surplus" />
            </div>
          )}
          {balance !== undefined && <Figure value={fmtMoney(balance, code, { compact: true })} label="balance at the end" tone={balance < 0 ? "neg" : "ink"} testId="period-balance" />}
          {pva && pva.actual.count > 0 && (
            <span data-testid="summary-actual">
              <Figure value={fmtMoney(pva.actual.expense, code, { compact: true })} label={pva.actual.expense > pva.plan.expense && pva.plan.expense > 0 ? "so far out · over plan" : "so far out"} tone={pva.actual.expense > pva.plan.expense && pva.plan.expense > 0 ? "neg" : "ink"} />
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
            {zeroY !== null && <clipPath id="tl-above-zero"><rect x={0} y={-20} width={Math.max(0, width)} height={zeroY + 20} /></clipPath>}
            <linearGradient id="tl-wash" gradientUnits="userSpaceOnUse" x1={0} x2={0} y1={TOP} y2={zeroY !== null && bMin < 0 ? zeroY : TOP + CHART_H}>
              <stop offset="0" stopColor="var(--ink)" stopOpacity={0.1} /><stop offset="1" stopColor="var(--ink)" stopOpacity={0} />
            </linearGradient>
            <linearGradient id="tl-wash-neg" x1="0" x2="0" y1="0" y2="1">
              <stop offset="0" stopColor="var(--neg)" stopOpacity={0.04} /><stop offset="1" stopColor="var(--neg)" stopOpacity={0.16} />
            </linearGradient>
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
          {/* The running balance: a smooth line in ink with a soft wash under it; red only where the money is gone. */}
          <g className="pointer-events-none" data-testid="balance-line">
            {areaPath && <path d={areaPath} fill="url(#tl-wash)" clipPath={zeroY !== null && bMin < 0 ? "url(#tl-above-zero)" : undefined} />}
            {debtPath && bMin < 0 && <path d={debtPath} fill="url(#tl-wash-neg)" clipPath="url(#tl-below-zero)" />}
            {curve && <path d={curve} fill="none" stroke="var(--ink)" strokeOpacity={0.7} strokeWidth={1.5} strokeLinecap="round" clipPath={bMin < 0 ? "url(#tl-above-zero)" : undefined} />}
            {curve && bMin < 0 && <path d={curve} fill="none" stroke="var(--neg)" strokeWidth={1.5} strokeLinecap="round" clipPath="url(#tl-below-zero)" />}
            {crossing && <circle cx={crossing[0]} cy={crossing[1]} r={3} fill="var(--neg)" data-testid="balance-zero" />}
            {(() => {
              const k = periods.indexOf(shownPeriod), b = balances[k];
              if (k < 0 || b === null || b === undefined) return null;
              const x = cxOf(k), y = by(b), neg = b < 0;
              const label = fmtMoney(b, project.currency, { compact: true });
              const right = x + 70 < width;
              return (
                <g style={{ transition: "transform 180ms cubic-bezier(.2,0,0,1)" }}>
                  <circle cx={x} cy={y} r={3.5} fill="var(--bg)" stroke={neg ? "var(--neg)" : "var(--ink)"} strokeWidth={1.5} />
                  <text x={right ? x + 8 : x - 8} y={y - 6 < TOP + 4 ? y + 14 : y - 6} textAnchor={right ? "start" : "end"} fontSize={10} fontWeight={600}
                    className={cx("tnum", neg ? "fill-[color:var(--neg)]" : "fill-[color:var(--ink)]")}
                    style={{ paintOrder: "stroke", stroke: "var(--bg)", strokeWidth: 3, strokeLinejoin: "round" }} data-testid="balance-dot-label">{label}</text>
                </g>
              );
            })()}
          </g>
          {/* The frame: the month on screen. */}
          <rect x={x0(idx) - 3} y={TOP - 5} width={colW + 6} height={CHART_H + 10} rx={7} fill="none" stroke="var(--accent)" strokeWidth={2} className="pointer-events-none" style={{ transition: "x 180ms cubic-bezier(.2,0,0,1)" }} />
        </svg>
      </div>
    </div>
  );
}
