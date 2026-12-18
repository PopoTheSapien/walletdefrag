import { useEffect, useMemo, useRef, useState } from "react";
import type { PeriodKey, PeriodProjection, PlanVsActual, Project, Transaction } from "@walletdefrag/domain";
import { diffPeriods, periodLabel, periodOf, planVsActual, projectPeriod, runway, todayISO } from "@walletdefrag/domain";
import { LOCALE, fmtMoney } from "../lib/format";
import { cx } from "./ui";
import { useStore } from "../store/useStore";

interface Pill { id: string; name: string; value: number; hue: number | null; x0: number; x1: number; itemId?: string; neg?: boolean; dashed?: boolean; actual?: number }
interface Drop { id: string; pill: Pill; xa0: number; xa1: number; ya: number; xb0: number; xb1: number; yb: number; down: boolean }
interface Carry { id: string; xa: number; xb: number; ya0: number; ya1: number; yb0: number; yb1: number }
interface MonthCol { p: PeriodKey; x0: number; proj: PeriodProjection; opening: number | null; closing: number | null; sources: Pill[]; sinks: Pill[]; drops: Drop[]; bar: { x0: number; x1: number; y0: number; y1: number }; tIn: number; tOut: number }

const SEG_W = 400, PAD_X = 34, GAP = 6, PILL = 10, TOP_LBL = 104, BOT_LBL = 122, BAR_MIN = 10;

function dropPath(d: Drop): string {
  // a = the pill's edge, b = the slot on the bar; for sinks the pill is below, so the slot is the upper edge.
  const ya = d.down ? d.ya : d.yb, yb = d.down ? d.yb : d.ya;
  const my = (ya + yb) / 2;
  return `M${d.xa0},${ya} C${d.xa0},${my} ${d.xb0},${my} ${d.xb0},${yb} L${d.xb1},${yb} C${d.xb1},${my} ${d.xa1},${my} ${d.xa1},${ya} Z`;
}
function carryPath(c: Carry): string {
  const mx = (c.xa + c.xb) / 2;
  return `M${c.xa},${c.ya0} C${mx},${c.ya0} ${mx},${c.yb0} ${c.xb},${c.yb0} L${c.xb},${c.yb1} C${mx},${c.yb1} ${mx},${c.ya1} ${c.xa},${c.ya1} Z`;
}

/** The money river. Time runs left to right, one column per month. Income rains in from the top, spending drains
 *  out at the bottom, and what is carried forward runs through the middle into the next month. Sizes are on a
 *  log scale so small amounts stay readable. */
export function FlowView({ project, txns, periods, period, onPickPeriod, width, height, highlightId, onPick }: {
  project: Project; txns: readonly Transaction[]; periods: PeriodKey[]; period: PeriodKey; onPickPeriod: (p: PeriodKey) => void;
  width: number; height: number; highlightId?: string | null; onPick?: (itemId: string) => void;
}) {
  const [hover, setHover] = useState<string | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const setFlowWindow = useStore((s) => s.setFlowWindow);
  const code = project.currency;
  const now = periodOf(todayISO());

  const report = () => {
    const el = scrollRef.current; if (!el || periods.length === 0) return;
    const a = Math.max(0, Math.floor((el.scrollLeft + 24) / SEG_W));
    const b = Math.min(periods.length - 1, Math.floor((el.scrollLeft + el.clientWidth - 24) / SEG_W));
    setFlowWindow({ from: periods[Math.min(a, b)]!, to: periods[Math.max(a, b)]! });
  };
  useEffect(() => { report(); return () => setFlowWindow(null); }, [width, periods]); // eslint-disable-line react-hooks/exhaustive-deps

  const model = useMemo(() => {
    const cat = (id: string) => project.categories.find((c) => c.id === id);
    const item = (id: string) => project.items.find((i) => i.id === id);
    const last = periods[periods.length - 1];
    const rw = last && last >= now ? runway(project, project.startingBalance ?? 0, now, diffPeriods(now, last) + 1) : null;
    const balanceAtEnd = (p: PeriodKey): number | null => (!rw || p < now ? null : rw.points[diffPeriods(now, p)]?.balance ?? null);
    const before = (p: PeriodKey): PeriodKey => { const i = periods.indexOf(p); return periods[i - 1] ?? p; };
    const openingOf = (p: PeriodKey): number | null => (p < now ? null : p === now ? project.startingBalance ?? 0 : balanceAtEnd(before(p)));

    const months = periods.map((p) => {
      const proj = projectPeriod(project, p);
      const opening = openingOf(p);
      const carriedIn = opening !== null && opening > 0 ? opening : 0;
      const available = carriedIn + proj.income;
      const total = Math.max(available, proj.expense);
      const incomes = proj.items.filter((ia) => ia.kind === "income" && ia.amount > 0).sort((a, b) => b.amount - a.amount);
      const cats = proj.byCategory.filter((c) => c.kind === "expense" && c.amount > 0).sort((a, b) => b.amount - a.amount);
      return { p, proj, opening, closing: balanceAtEnd(p), carriedIn, total, short: total - available, forward: total - proj.expense, incomes, cats };
    });
    // Log scale: w = scale · log2(1 + amount / base).
    const maxTotal = Math.max(1, ...months.map((m) => m.total));
    const base = maxTotal / 150;
    const f = (v: number) => (v > 0 ? Math.log2(1 + v / base) : 0);
    const room = SEG_W - PAD_X * 2;
    let scale = Infinity;
    for (const m of months) {
      const src = [...m.incomes.map((i) => f(i.amount)), ...(m.short > 0 ? [f(m.short)] : [])];
      const snk = [...m.cats.map((c) => f(c.amount)), ...(m.forward > 0 && m.opening === null ? [f(m.forward)] : [])];
      for (const side of [src, snk]) { const sum = side.reduce((t, u) => t + u, 0); if (sum > 0) scale = Math.min(scale, Math.max(0, room - GAP * (side.length - 1)) / sum); }
    }
    if (!Number.isFinite(scale)) scale = 0;
    const wOf = (v: number) => Math.max(v > 0 ? 3 : 0, f(v) * scale);
    const tOf = (v: number) => (v > 0 ? Math.max(6, Math.min(56, f(v) * scale * 0.5)) : 0); // carry thickness
    const tMax = Math.max(BAR_MIN, ...months.map((m) => Math.max(tOf(m.carriedIn), tOf(m.forward))));
    const drop = Math.max(56, (height - TOP_LBL - BOT_LBL - PILL * 2 - tMax) / 2);
    const yTopPill = TOP_LBL, yBar = yTopPill + PILL + drop;
    const hasActuals = (pva: PlanVsActual) => pva.actual.count > 0;

    const cols: MonthCol[] = months.map((m, mi) => {
      const x0 = mi * SEG_W;
      const pva = planVsActual(project, txns, m.p);
      const act = hasActuals(pva) ? pva : null;
      const srcDefs: Omit<Pill, "x0" | "x1">[] = m.incomes.map((ia) => ({ id: `${m.p}:s:${ia.itemId}`, name: item(ia.itemId)?.name ?? "Income", value: ia.amount, hue: cat(ia.categoryId)?.hue ?? 150, itemId: ia.itemId, actual: act?.items[ia.itemId]?.actual }));
      if (m.short > 0) srcDefs.push({ id: `${m.p}:short`, name: m.opening === null ? "Shortfall" : "Overdrawn", value: m.short, hue: null, neg: true });
      const snkDefs: Omit<Pill, "x0" | "x1">[] = m.cats.map((c) => ({ id: `${m.p}:c:${c.categoryId}`, name: cat(c.categoryId)?.name ?? "Category", value: c.amount, hue: cat(c.categoryId)?.hue ?? 40, actual: act?.categories.find((x) => x.categoryId === c.categoryId && x.kind === "expense")?.actual }));
      if (m.forward > 0 && m.opening === null) snkDefs.push({ id: `${m.p}:left`, name: "Left over", value: m.forward, hue: 150, dashed: true });
      // Pills spread across the column (room for labels); their slots on the bar are packed tight, so the ribbons funnel.
      const cxm = x0 + SEG_W / 2;
      const lay = (defs: Omit<Pill, "x0" | "x1">[]): { pills: Pill[]; slots: [number, number][] } => {
        const widths = defs.map((d) => wOf(d.value));
        const sum = widths.reduce((t, w) => t + w, 0);
        const gap = defs.length > 1 ? Math.min(44, Math.max(GAP, (room - sum) / (defs.length - 1))) : 0;
        let x = cxm - (sum + gap * Math.max(0, defs.length - 1)) / 2;
        const pills: Pill[] = defs.map((d, i) => { const w = widths[i]!; const pl = { ...d, x0: x, x1: x + w }; x += w + gap; return pl; });
        let sx = cxm - sum / 2;
        const slots: [number, number][] = widths.map((w) => { const sl: [number, number] = [sx, sx + w]; sx += w; return sl; });
        return { pills, slots };
      };
      const S = lay(srcDefs), K = lay(snkDefs);
      const sources = S.pills, sinks = K.pills;
      const inW = S.slots.length ? S.slots[S.slots.length - 1]![1] - S.slots[0]![0] : 0;
      const outW = K.slots.length ? K.slots[K.slots.length - 1]![1] - K.slots[0]![0] : 0;
      const barW = Math.max(28, inW, outW);
      const tIn = tOf(m.carriedIn), tOut = m.opening === null ? 0 : tOf(m.forward);
      const t = Math.max(BAR_MIN, tIn, tOut);
      const bar = { x0: cxm - barW / 2, x1: cxm + barW / 2, y0: yBar + (tMax - t) / 2, y1: yBar + (tMax - t) / 2 + t };
      const drops: Drop[] = [
        ...sources.map((pl, i): Drop => ({ id: `${pl.id}>bar`, pill: pl, xa0: pl.x0, xa1: pl.x1, ya: yTopPill + PILL, xb0: S.slots[i]![0], xb1: S.slots[i]![1], yb: bar.y0, down: true })),
        ...sinks.map((pl, i): Drop => ({ id: `bar>${pl.id}`, pill: pl, xa0: pl.x0, xa1: pl.x1, ya: bar.y1, xb0: K.slots[i]![0], xb1: K.slots[i]![1], yb: bar.y1 + drop, down: false })),
      ];
      return { p: m.p, x0, proj: m.proj, opening: m.opening, closing: m.closing, sources, sinks, drops, bar, tIn, tOut };
    });
    const carries: Carry[] = [];
    cols.forEach((c, i) => {
      const n = cols[i + 1];
      if (!n || c.tOut <= 0 || n.tIn <= 0) return;
      const ya = (c.bar.y0 + c.bar.y1) / 2, yb = (n.bar.y0 + n.bar.y1) / 2;
      carries.push({ id: `${c.p}>>${n.p}`, xa: c.bar.x1, xb: n.bar.x0, ya0: ya - c.tOut / 2, ya1: ya + c.tOut / 2, yb0: yb - n.tIn / 2, yb1: yb + n.tIn / 2 });
    });
    return { cols, carries, totalW: periods.length * SEG_W, yTopPill, yBottomPill: yBar + tMax + drop, drop };
  }, [project, txns, periods, height, now]);

  useEffect(() => {
    const el = scrollRef.current?.querySelector<HTMLElement>(`[data-flow-month="${period}"]`);
    el?.scrollIntoView({ behavior: "smooth", inline: "center", block: "nearest" });
  }, [period]);

  if (width <= 0 || height <= 0) return null;
  const active = hover ?? (highlightId ? `s:${highlightId}` : null);
  const isActive = (id: string) => !!active && (id === active || id.endsWith(active));
  const tone = (hue: number | null, neg?: boolean) => neg ? "var(--neg)" : hue === null ? "var(--flow-mid)" : `oklch(var(--flow-l) var(--flow-c) ${hue})`;
  const anim = { transition: "d 220ms cubic-bezier(.2,0,0,1), opacity 200ms" } as const;
  const gid = (id: string) => `fg-${id.replace(/[^a-zA-Z0-9]/g, "_")}`;
  const H = height;
  const spacing = (ps: Pill[], i: number) => {
    if (ps.length <= 1) return SEG_W;
    const c = (p: Pill) => (p.x0 + p.x1) / 2;
    const l = i > 0 ? c(ps[i]!) - c(ps[i - 1]!) : Infinity, r = i < ps.length - 1 ? c(ps[i + 1]!) - c(ps[i]!) : Infinity;
    return Math.min(l, r);
  };

  const PillRect = ({ pl, y }: { pl: Pill; y: number }) => (
    <g onMouseEnter={() => setHover(pl.id)} onClick={() => { if (pl.itemId && onPick) onPick(pl.itemId); }} style={{ cursor: pl.itemId ? "pointer" : "default" }}>
      <rect x={pl.x0} y={y} width={Math.max(2, pl.x1 - pl.x0)} height={PILL} rx={PILL / 2} fill={pl.dashed ? "none" : tone(pl.hue, pl.neg)} stroke={pl.dashed ? "var(--pos)" : "none"} strokeDasharray={pl.dashed ? "3 3" : undefined}
        opacity={active && !isActive(pl.id) ? 0.55 : 1} style={{ transition: "opacity 200ms, x 220ms, width 220ms" }} />
      {pl.actual !== undefined && pl.value > 0 && (
        <rect x={pl.x0} y={y + 2} width={Math.min(1, pl.actual / pl.value) * (pl.x1 - pl.x0)} height={PILL - 4} rx={(PILL - 4) / 2} fill="var(--ink)" opacity={0.4} />
      )}
    </g>
  );
  /** Horizontal when there is room, otherwise angled like a dense axis. Top labels sit above the pill, bottom ones below. */
  const PillLabel = ({ pl, y, top, space }: { pl: Pill; y: number; top: boolean; space: number }) => {
    const w = Math.max(pl.x1 - pl.x0, space), cxp = (pl.x0 + pl.x1) / 2;
    const name = <tspan className={cx("fill-[color:var(--ink)]", pl.neg && "fill-[color:var(--neg)]")} fontWeight={500}>{pl.name}</tspan>;
    const amt = fmtMoney(pl.value, code, { compact: true });
    if (w >= 84) {
      return (
        <text x={cxp} y={top ? y - 18 : y + PILL + 16} textAnchor="middle" fontSize={11.5} className="pointer-events-none">
          {name}<tspan x={cxp} dy={13} className="fill-[color:var(--muted)] tnum" fontSize={10.5}>{amt}</tspan>
        </text>
      );
    }
    const ax = cxp, ay = top ? y - 8 : y + PILL + 8;
    return (
      <text x={ax} y={ay} fontSize={11} textAnchor="start" className="pointer-events-none" transform={`rotate(${top ? -56 : 56} ${ax} ${ay})`}>
        {name}<tspan className="fill-[color:var(--muted)] tnum" fontSize={10}> {amt}</tspan>
      </text>
    );
  };

  return (
    <div ref={scrollRef} className="relative overflow-x-auto overflow-y-hidden scroll-smooth" style={{ width, height }} data-testid="flow-view" onScroll={report}>
      <svg width={model.totalW} height={H} className="block" onMouseLeave={() => setHover(null)}>
        <defs>
          {model.cols.flatMap((c) => c.drops).map((d) => (
            <linearGradient key={gid(d.id)} id={gid(d.id)} gradientUnits="userSpaceOnUse" x1={0} x2={0} y1={d.down ? d.ya : d.yb} y2={d.down ? d.yb : d.ya}>
              <stop offset="0" stopColor={tone(d.pill.hue, d.pill.neg)} /><stop offset="1" stopColor="var(--flow-mid)" />
            </linearGradient>
          ))}
        </defs>
        {model.cols.map((c, mi) => {
          const selected = c.p === period;
          const on = (id: string) => !active || isActive(id);
          return (
            <g key={c.p} data-flow-month={c.p} data-testid="flow-month" aria-current={selected || undefined}>
              <rect x={c.x0 + 6} y={6} width={SEG_W - 12} height={H - 12} rx={12} fill="var(--accent)" opacity={selected ? 0.07 : 0}
                onClick={() => onPickPeriod(c.p)} style={{ cursor: "pointer", transition: "opacity 180ms" }} />
              {mi > 0 && <line x1={c.x0} x2={c.x0} y1={14} y2={H - 14} stroke="var(--border)" strokeDasharray="2 4" />}
              {c.drops.map((d) => (
                <path key={d.id} d={dropPath(d)} fill={`url(#${gid(d.id)})`} opacity={on(d.pill.id) ? 0.8 : 0.3}
                  style={{ ...anim, d: `path("${dropPath(d)}")` } as React.CSSProperties} onMouseEnter={() => setHover(d.pill.id)} />
              ))}
              {/* The month: a bar the river runs through. */}
              <rect x={c.bar.x0} y={c.bar.y0} width={Math.max(8, c.bar.x1 - c.bar.x0)} height={c.bar.y1 - c.bar.y0} rx={Math.min(6, (c.bar.y1 - c.bar.y0) / 2)} fill="var(--flow-bar)" opacity={0.9} style={{ transition: "all 220ms" }} />
              {c.sources.map((pl) => <PillRect key={pl.id} pl={pl} y={model.yTopPill} />)}
              {c.sinks.map((pl) => <PillRect key={pl.id} pl={pl} y={model.yBottomPill} />)}
              {c.sources.map((pl, i) => <PillLabel key={pl.id} pl={pl} y={model.yTopPill} top space={spacing(c.sources, i)} />)}
              {c.sinks.map((pl, i) => <PillLabel key={pl.id} pl={pl} y={model.yBottomPill} top={false} space={spacing(c.sinks, i)} />)}
              {c.sources.length === 0 && <text x={c.x0 + SEG_W / 2} y={model.yTopPill + 4} textAnchor="middle" fontSize={11} className="fill-[color:var(--muted)]">no income</text>}
              {c.sinks.length === 0 && <text x={c.x0 + SEG_W / 2} y={model.yBottomPill + 8} textAnchor="middle" fontSize={11} className="fill-[color:var(--muted)]">no spending</text>}
              <g className="pointer-events-none">
                <rect x={c.x0 + 14} y={10} width={74} height={20} rx={10} fill={selected ? "var(--accent)" : "var(--surface-glass-2)"} stroke={selected ? "none" : "var(--border)"} />
                <text x={c.x0 + 14 + 37} y={24} textAnchor="middle" fontSize={11} fontWeight={600} className={selected ? "fill-[color:var(--accent-ink)]" : "fill-[color:var(--ink)]"}>{periodLabel(c.p, LOCALE)}</text>
                <text x={c.x0 + 14} y={44} textAnchor="start" fontSize={10.5} className="fill-[color:var(--muted)] tnum">
                  {fmtMoney(c.proj.income, code, { compact: true })} in · {fmtMoney(c.proj.expense, code, { compact: true })} out{c.closing !== null ? ` · ${fmtMoney(c.closing, code, { compact: true })} at the end` : ""}
                </text>
                {c.opening !== null && c.opening > 0 && (
                  <text x={c.bar.x0 - 6} y={(c.bar.y0 + c.bar.y1) / 2 + 4} textAnchor="end" fontSize={10.5} className="fill-[color:var(--muted)] tnum">{fmtMoney(c.opening, code, { compact: true })}</text>
                )}
              </g>
            </g>
          );
        })}
        {model.carries.map((c) => (
          <path key={c.id} d={carryPath(c)} fill="var(--flow-carry)" opacity={0.7} style={{ ...anim, d: `path("${carryPath(c)}")` } as React.CSSProperties} />
        ))}
      </svg>
      {model.cols.length > 0 && model.cols.every((c) => c.sources.length === 0 && c.sinks.length === 0) && (
        <div className="absolute inset-0 grid place-items-center text-sm text-muted">Nothing flows yet. Add income and spending on the left.</div>
      )}
    </div>
  );
}
