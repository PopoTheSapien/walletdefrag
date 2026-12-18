import { useEffect, useMemo, useRef, useState } from "react";
import type { PeriodKey, PeriodProjection, PlanVsActual, Project, Transaction } from "@walletdefrag/domain";
import { diffPeriods, periodLabel, periodOf, planVsActual, projectPeriod, runway, todayISO } from "@walletdefrag/domain";
import { LOCALE, fmtMoney } from "../lib/format";
import { cx } from "./ui";
import { useStore } from "../store/useStore";

interface Node { id: string; name: string; value: number; real: number; hue: number | null; y0: number; y1: number; itemId?: string; neg?: boolean; carry?: boolean; actual?: number }
interface Link { id: string; from: Node; to: Node; xa: number; xb: number; y0a: number; y1a: number; y0b: number; y1b: number; hue: number | null; neg?: boolean; carry?: boolean }
interface MonthFlow { p: PeriodKey; x0: number; proj: PeriodProjection; opening: number | null; closing: number | null; sources: Node[]; month: Node; sinks: Node[]; links: Link[]; carryOut: Node | null; splitY: number }

const NODE_W = 8, GAP = 8, PAD_Y = 30;
// Within a segment: a label gutter, the sources, a run of ribbons, the month bar, a run of ribbons, the sinks, a label gutter.
const L_GUT = 108, RUN = 128, R_GUT = 124;
const SRC_X = L_GUT, MONTH_X = SRC_X + NODE_W + RUN, SINK_X = MONTH_X + NODE_W + RUN, SEG_W = SINK_X + NODE_W + R_GUT;

function ribbon(xa: number, xb: number, y0a: number, y1a: number, y0b: number, y1b: number): string {
  const mx = (xa + xb) / 2;
  return `M${xa},${y0a} C${mx},${y0a} ${mx},${y0b} ${xb},${y0b} L${xb},${y1b} C${mx},${y1b} ${mx},${y1a} ${xa},${y1a} Z`;
}

/** The money river: every month of the plan side by side, scrolling sideways. Income joins from above, spending
 *  leaves from above, and what is carried forward runs along the bottom straight into the next month as what is
 *  carried in. One vertical scale for all months, so the same amount is the same height everywhere. */
export function FlowView({ project, txns, periods, period, onPickPeriod, width, height, highlightId, onPick }: {
  project: Project; txns: readonly Transaction[]; periods: PeriodKey[]; period: PeriodKey; onPickPeriod: (p: PeriodKey) => void;
  width: number; height: number; highlightId?: string | null; onPick?: (itemId: string) => void;
}) {
  const [hover, setHover] = useState<string | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const setFlowWindow = useStore((s) => s.setFlowWindow);
  const hidden = useStore((s) => s.hiddenFlow);
  const toggleHidden = useStore((s) => s.toggleHiddenFlow);
  const showAllFlow = useStore((s) => s.showAllFlow);
  const LEGEND_H = 34;
  // Tell the view finder which months are on screen.
  const report = () => {
    const el = scrollRef.current; if (!el || periods.length === 0) return;
    const a = Math.max(0, Math.floor((el.scrollLeft + 24) / SEG_W));
    const b = Math.min(periods.length - 1, Math.floor((el.scrollLeft + el.clientWidth - 24) / SEG_W));
    setFlowWindow({ from: periods[Math.min(a, b)]!, to: periods[Math.max(a, b)]! });
  };
  useEffect(() => { report(); return () => setFlowWindow(null); }, [width, periods]); // eslint-disable-line react-hooks/exhaustive-deps
  const code = project.currency;
  const now = periodOf(todayISO());

  const model = useMemo(() => {
    const cat = (id: string) => project.categories.find((c) => c.id === id);
    const item = (id: string) => project.items.find((i) => i.id === id);
    const last = periods[periods.length - 1];
    const rw = last && last >= now ? runway(project, project.startingBalance ?? 0, now, diffPeriods(now, last) + 1) : null;
    const balanceAtEnd = (p: PeriodKey): number | null => {
      if (!rw || p < now) return null;
      return rw.points[diffPeriods(now, p)]?.balance ?? null;
    };
    const openingOf = (p: PeriodKey): number | null => (p < now ? null : p === now ? project.startingBalance ?? 0 : balanceAtEnd(periodsBefore(p)));
    const periodsBefore = (p: PeriodKey): PeriodKey => { const i = periods.indexOf(p); return periods[i - 1] ?? p; };

    // Layout comes from the plan with every item switched on, so switching one off never moves the others.
    const full: Project = { ...project, items: project.items.map((i) => (i.enabled === false ? { ...i, enabled: undefined } : i)) };
    const rwFull = last && last >= now ? runway(full, full.startingBalance ?? 0, now, diffPeriods(now, last) + 1) : null;
    const fullBalanceAtEnd = (p: PeriodKey): number | null => (!rwFull || p < now ? null : rwFull.points[diffPeriods(now, p)]?.balance ?? null);
    const fullOpeningOf = (p: PeriodKey): number | null => (p < now ? null : p === now ? full.startingBalance ?? 0 : fullBalanceAtEnd(periodsBefore(p)));
    const months = periods.map((p) => {
      const proj = projectPeriod(project, p);
      const fullProj = projectPeriod(full, p);
      const opening = openingOf(p);
      const carriedIn = opening !== null && opening > 0 ? opening : 0;
      const available = carriedIn + proj.income;
      const total = Math.max(available, proj.expense);
      const fo = fullOpeningOf(p);
      const fCarriedIn = fo !== null && fo > 0 ? fo : 0;
      const fAvailable = fCarriedIn + fullProj.income;
      const fTotal = Math.max(fAvailable, fullProj.expense);
      return { p, proj, fullProj, opening, closing: balanceAtEnd(p), carriedIn, total, short: total - available, forward: total - proj.expense,
        fCarriedIn, fTotal, fShort: fTotal - fAvailable, fForward: fTotal - fullProj.expense };
    });
    const usable = height - PAD_Y * 2 - 12;
    // Heights are logarithmic: h = scale · log2(1 + amount / base). Big amounts are squeezed, small ones stay legible.
    const maxTotal = Math.max(1, ...months.map((m) => m.fTotal));
    const base = maxTotal / 150;
    const f = (v: number) => (v > 0 ? Math.log2(1 + v / base) : 0);
    // Fixed order, never re-sorted: items as they stand in the project, categories as they stand in the project.
    const itemRank = new Map(project.items.map((i, k) => [i.id, k]));
    const catRank = new Map(project.categories.map((c, k) => [c.id, k]));
    const visibleIncomes = (m: (typeof months)[number]) => m.fullProj.items.filter((i) => i.kind === "income" && i.amount > 0 && !hidden.has(`s:${i.itemId}`)).sort((x, y) => (itemRank.get(x.itemId) ?? 0) - (itemRank.get(y.itemId) ?? 0));
    const visibleCats = (m: (typeof months)[number]) => m.fullProj.byCategory.filter((c) => c.kind === "expense" && c.amount > 0 && !hidden.has(`c:${c.categoryId}`)).sort((x, y) => (catRank.get(x.categoryId) ?? 0) - (catRank.get(y.categoryId) ?? 0));
    const realIncome = (m: (typeof months)[number], itemId: string) => m.proj.items.find((i) => i.itemId === itemId)?.amount ?? 0;
    const realCat = (m: (typeof months)[number], categoryId: string) => m.proj.byCategory.find((c) => c.kind === "expense" && c.categoryId === categoryId)?.amount ?? 0;
    const carryOn = !hidden.has("carry");
    // The cascade: a month bar is its inflows stacked on top of its outflows, so the scale fits both zones.
    let scale = Infinity;
    for (const m of months) {
      const src = [...visibleIncomes(m).map((i) => f(i.amount)), ...(carryOn && m.fCarriedIn > 0 ? [f(m.fCarriedIn)] : []), ...(m.fShort > 0 ? [f(m.fShort)] : [])];
      const snk = [...visibleCats(m).map((c) => f(c.amount)), ...(carryOn && m.fForward > 0 ? [f(m.fForward)] : [])];
      const units = src.reduce((t, u) => t + u, 0) + snk.reduce((t, u) => t + u, 0);
      const gaps = GAP * Math.max(0, src.length + snk.length - 1);
      if (units > 0) scale = Math.min(scale, Math.max(0, usable - gaps) / units);
    }
    if (!Number.isFinite(scale)) scale = 0;
    const hOf = (v: number) => f(v) * scale;
    const hasActuals = (pva: PlanVsActual) => pva.actual.count > 0;

    const flows: MonthFlow[] = months.map((m, mi) => {
      const x0 = mi * SEG_W;
      const pva = planVsActual(project, txns, m.p);
      const act = hasActuals(pva) ? pva : null;
      // Inflows in fixed order, then what was carried in, then any shortfall.
      const srcDefs: Omit<Node, "y0" | "y1">[] = visibleIncomes(m)
        .map((ia) => ({ id: `${m.p}:s:${ia.itemId}`, name: item(ia.itemId)?.name ?? "Income", value: ia.amount, real: realIncome(m, ia.itemId), hue: cat(ia.categoryId)?.hue ?? 150, itemId: ia.itemId, actual: act?.items[ia.itemId]?.actual }));
      if (carryOn && m.fCarriedIn > 0) srcDefs.push({ id: `${m.p}:in`, name: "Carried in", value: m.fCarriedIn, real: m.carriedIn, hue: null, carry: true });
      if (m.fShort > 0) srcDefs.push({ id: `${m.p}:short`, name: m.opening === null ? "Shortfall" : "Overdrawn", value: m.fShort, real: m.short, hue: null, neg: true });
      // Outflows in fixed order, then what is carried forward.
      const sinkDefs: Omit<Node, "y0" | "y1">[] = visibleCats(m)
        .map((c) => ({ id: `${m.p}:c:${c.categoryId}`, name: cat(c.categoryId)?.name ?? "Category", value: c.amount, real: realCat(m, c.categoryId), hue: cat(c.categoryId)?.hue ?? 40, actual: act?.categories.find((x) => x.categoryId === c.categoryId && x.kind === "expense")?.actual }));
      if (carryOn && m.fForward > 0) sinkDefs.push({ id: `${m.p}:out`, name: m.opening === null ? "Left over" : "Carried forward", value: m.fForward, real: m.forward, hue: null, carry: true });
      // Stack from the top: inflow zone, then outflow zone. Side nodes sit level with their slot on the bar.
      let y = PAD_Y;
      const sources: Node[] = srcDefs.map((d) => { const h = hOf(d.value); const n = { ...d, y0: y, y1: y + h }; y += h + GAP; return n; });
      const splitY = y;
      const sinks: Node[] = sinkDefs.map((d) => { const h = hOf(d.value); const n = { ...d, y0: y, y1: y + h }; y += h + GAP; return n; });
      const barBottom = Math.max(y - GAP, PAD_Y + 8);
      const month: Node = { id: `${m.p}:m`, name: periodLabel(m.p, LOCALE), value: m.fTotal, real: m.total, hue: null, y0: PAD_Y, y1: barBottom };
      const links: Link[] = [
        ...sources.map((n): Link => ({ id: `${n.id}>m`, from: n, to: month, xa: x0 + SRC_X + NODE_W, xb: x0 + MONTH_X, y0a: n.y0, y1a: n.y1, y0b: n.y0, y1b: n.y1, hue: n.hue, neg: n.neg, carry: n.carry })),
        ...sinks.map((n): Link => ({ id: `m>${n.id}`, from: month, to: n, xa: x0 + MONTH_X + NODE_W, xb: x0 + SINK_X, y0a: n.y0, y1a: n.y1, y0b: n.y0, y1b: n.y1, hue: n.hue, carry: n.carry })),
      ];
      const carryOut = sinks.find((n) => n.carry && m.opening !== null) ?? null;
      return { p: m.p, x0, proj: m.proj, opening: m.opening, closing: m.closing, sources, month, sinks, links, carryOut, splitY };
    });
    // The river: carried forward of one month into carried in of the next.
    const carries: Link[] = [];
    flows.forEach((f, i) => {
      const next = flows[i + 1];
      const into = next?.sources.find((n) => n.carry);
      if (f.carryOut && into) carries.push({ id: `${f.p}>>${next!.p}`, from: f.carryOut, to: into, xa: f.x0 + SINK_X + NODE_W, xb: next!.x0 + SRC_X, y0a: f.carryOut.y0, y1a: f.carryOut.y1, y0b: into.y0, y1b: into.y1, hue: null, carry: true });
    });
    return { flows, carries, totalW: periods.length * SEG_W };
  }, [project, txns, periods, height, now, hidden]);

  // Keep the month on screen in view.
  useEffect(() => {
    const el = scrollRef.current?.querySelector<HTMLElement>(`[data-flow-month="${period}"]`);
    el?.scrollIntoView({ behavior: "smooth", inline: "center", block: "nearest" });
  }, [period]);

  // Legend: every stream as a chip; click to hide or show it.
  const legend = useMemo(() => {
    const cat = (id: string) => project.categories.find((c) => c.id === id);
    const items: { key: string; name: string; hue: number | null; carry?: boolean }[] = [];
    const seenS = new Set<string>(), seenC = new Set<string>();
    for (const p of periods) {
      const proj = projectPeriod(project, p);
      for (const ia of proj.items) if (ia.kind === "income" && ia.amount > 0 && !seenS.has(ia.itemId)) { seenS.add(ia.itemId); items.push({ key: `s:${ia.itemId}`, name: project.items.find((i) => i.id === ia.itemId)?.name ?? "Income", hue: cat(ia.categoryId)?.hue ?? 150 }); }
      for (const c of proj.byCategory) if (c.kind === "expense" && c.amount > 0 && !seenC.has(c.categoryId)) { seenC.add(c.categoryId); items.push({ key: `c:${c.categoryId}`, name: cat(c.categoryId)?.name ?? "Category", hue: cat(c.categoryId)?.hue ?? 40 }); }
    }
    items.push({ key: "carry", name: "Carried balance", hue: null, carry: true });
    return items;
  }, [project, periods]);

  if (width <= 0 || height <= 0) return null;
  const active = hover ?? (highlightId ? `s:${highlightId}` : null);
  const isActive = (id: string) => !!active && (id === active || id.endsWith(active));
  const linkOn = (l: Link) => !active || isActive(l.from.id) || isActive(l.to.id);
  const tone = (hue: number | null, neg?: boolean, carry?: boolean) => neg ? "var(--neg)" : carry ? "var(--flow-carry)" : hue === null ? "var(--flow-mid)" : `oklch(var(--flow-l) var(--flow-c) ${hue})`;
  const anim = { transition: "d 220ms cubic-bezier(.2,0,0,1), opacity 200ms" } as const;
  const H = height - LEGEND_H;
  const gid = (l: Link) => `fg-${l.id.replace(/[^a-zA-Z0-9]/g, "_")}`;

  const onShare = (n: Node) => (n.value > 0 ? Math.max(0, Math.min(1, n.real / n.value)) : 1);
  const NodeRect = ({ n, x, bar }: { n: Node; x: number; bar?: boolean }) => {
    const h = Math.max(2, n.y1 - n.y0), share = bar ? 1 : onShare(n), hOn = h * share;
    return (
    <g onMouseEnter={() => setHover(n.id)} onClick={() => { if (n.itemId && onPick) onPick(n.itemId); }} style={{ cursor: n.itemId ? "pointer" : "default" }}>
      {share < 1 && <rect x={x + 0.5} y={n.y0 + 0.5} width={NODE_W - 1} height={h - 1} rx={NODE_W / 2} fill="none" stroke={tone(n.hue, n.neg, n.carry)} strokeDasharray="3 3" opacity={0.7} />}
      {hOn > 0 && <rect x={x} y={n.y0} width={NODE_W} height={hOn} rx={Math.min(NODE_W / 2, hOn / 2)} fill={bar ? "var(--flow-bar)" : tone(n.hue, n.neg, n.carry)}
        opacity={active && !isActive(n.id) ? 0.6 : 1} style={{ transition: "opacity 200ms, y 220ms, height 220ms" }} />}
      {n.actual !== undefined && n.real > 0 && (
        <rect x={x + 2} y={n.y1 - Math.min(1, n.actual / n.real) * (n.y1 - n.y0)} width={NODE_W - 4} height={Math.min(1, n.actual / n.real) * (n.y1 - n.y0)} rx={(NODE_W - 4) / 2} fill="var(--ink)" opacity={0.4} />
      )}
    </g>
    );
  };
  const Label = ({ n, x, anchor }: { n: Node; x: number; anchor: "start" | "end" }) => {
    const h = n.y1 - n.y0;
    if (h < 6) return null;
    const cy = (n.y0 + n.y1) / 2;
    const two = h >= 28;
    return (
      <text x={x} y={two ? cy - 2 : cy + 4} textAnchor={anchor} fontSize={12} className="pointer-events-none">
        <tspan className={cx("fill-[color:var(--ink)]", n.neg && "fill-[color:var(--neg)]")} fontWeight={500}>{n.name}</tspan>
        {two ? <tspan x={x} dy={14} className="fill-[color:var(--muted)] tnum" fontSize={11}>{n.real > 0 ? fmtMoney(n.real, code, { compact: true }) : "off"}</tspan>
             : <tspan className="fill-[color:var(--muted)] tnum" fontSize={11}> {n.real > 0 ? fmtMoney(n.real, code, { compact: true }) : "off"}</tspan>}
      </text>
    );
  };

  return (
    <div className="flex flex-col" style={{ width, height }} data-testid="flow-view">
      <div className="flex items-center gap-1.5 flex-wrap px-1 shrink-0" style={{ height: LEGEND_H }} data-testid="flow-legend">
        {legend.map((l) => {
          const off = hidden.has(l.key);
          return (
            <button key={l.key} type="button" onClick={() => toggleHidden(l.key)} aria-pressed={!off} title={off ? `Show ${l.name}` : `Hide ${l.name}`}
              className={cx("inline-flex items-center gap-1.5 h-6 px-2 rounded-[6px] text-[11px] border transition-colors", off ? "border-border text-muted line-through decoration-muted/60" : "border-transparent text-ink hover:bg-[color:var(--surface-glass)]")}>
              <i className="inline-block w-2.5 h-2.5 rounded-[3px]" style={{ background: l.carry ? "var(--flow-carry)" : `oklch(var(--flow-l) var(--flow-c) ${l.hue})`, opacity: off ? 0.4 : 1 }} />
              {l.name}
            </button>
          );
        })}
        {hidden.size > 0 && <button type="button" onClick={showAllFlow} className="h-6 px-2 rounded-[6px] text-[11px] text-accent hover:bg-[color:var(--surface-glass)]">Show all</button>}
      </div>
      <div ref={scrollRef} className="relative overflow-x-auto overflow-y-hidden scroll-smooth flex-1 min-h-0" onScroll={report}>
      <svg width={model.totalW} height={H} className="block" onMouseLeave={() => setHover(null)}>
        <defs>
          {model.flows.flatMap((f) => f.links).concat(model.carries).map((l) => {
            const a = l.from.id.endsWith(":m") ? "var(--flow-mid)" : tone(l.hue, l.neg, l.carry);
            const b = l.to.id.endsWith(":m") ? "var(--flow-mid)" : tone(l.hue, l.neg, l.carry);
            return (
              <linearGradient key={gid(l)} id={gid(l)} gradientUnits="userSpaceOnUse" x1={l.xa} x2={l.xb} y1={0} y2={0}>
                <stop offset="0" stopColor={a} /><stop offset="1" stopColor={b} />
              </linearGradient>
            );
          })}
        </defs>
        {model.flows.map((f, mi) => {
          const selected = f.p === period;
          return (
            <g key={f.p} data-flow-month={f.p} data-testid="flow-month" aria-current={selected || undefined}>
              <rect x={f.x0 + 6} y={6} width={SEG_W - 12} height={H - 12} rx={12} fill="var(--accent)" opacity={selected ? 0.07 : 0}
                onClick={() => onPickPeriod(f.p)} style={{ cursor: "pointer", transition: "opacity 180ms" }} />
              {mi > 0 && <line x1={f.x0} x2={f.x0} y1={PAD_Y} y2={H - PAD_Y} stroke="var(--border)" strokeDasharray="2 4" />}
              {f.links.map((l) => {
                const side = l.from.id.endsWith(":m") ? l.to : l.from;
                const share = onShare(side);
                const d = ribbon(l.xa, l.xb, l.y0a, l.y0a + (l.y1a - l.y0a) * share, l.y0b, l.y0b + (l.y1b - l.y0b) * share);
                return (
                  <g key={l.id} onMouseEnter={() => setHover(side.id)}>
                    {share < 1 && <path d={ribbon(l.xa, l.xb, l.y0a, l.y1a, l.y0b, l.y1b)} fill="none" stroke={tone(l.hue, l.neg, l.carry)} strokeDasharray="3 3" opacity={0.5} />}
                    {share > 0 && <path d={d} fill={`url(#${gid(l)})`} opacity={linkOn(l) ? (l.carry ? 0.6 : 0.8) : 0.3} style={{ ...anim, d: `path("${d}")` } as React.CSSProperties} />}
                  </g>
                );
              })}
              {f.sources.map((n) => <NodeRect key={n.id} n={n} x={f.x0 + SRC_X} />)}
              <NodeRect n={f.month} x={f.x0 + MONTH_X} bar />
              <line x1={f.x0 + MONTH_X - 3} x2={f.x0 + MONTH_X + NODE_W + 3} y1={f.splitY - GAP / 2} y2={f.splitY - GAP / 2} stroke="var(--bg)" strokeWidth={2} className="pointer-events-none" />
              {f.sinks.map((n) => <NodeRect key={n.id} n={n} x={f.x0 + SINK_X} />)}
              {f.sources.map((n) => <Label key={n.id} n={n} x={f.x0 + SRC_X - 8} anchor="end" />)}
              {f.sinks.map((n) => <Label key={n.id} n={n} x={f.x0 + SINK_X + NODE_W + 8} anchor="start" />)}
              <g className="pointer-events-none">
                <rect x={f.x0 + MONTH_X + NODE_W / 2 - 34} y={f.month.y0 - 28} width={68} height={20} rx={10} fill={selected ? "var(--accent)" : "var(--surface-glass-2)"} stroke={selected ? "none" : "var(--border)"} />
                <text x={f.x0 + MONTH_X + NODE_W / 2} y={f.month.y0 - 14} textAnchor="middle" fontSize={11} fontWeight={600} className={selected ? "fill-[color:var(--accent-ink)]" : "fill-[color:var(--ink)]"}>{periodLabel(f.p, LOCALE)}</text>
              </g>
              <text x={f.x0 + MONTH_X + NODE_W / 2} y={f.month.y1 + 16} textAnchor="middle" fontSize={10.5} className="fill-[color:var(--muted)] tnum pointer-events-none">
                {fmtMoney(f.proj.income, code, { compact: true })} in · {fmtMoney(f.proj.expense, code, { compact: true })} out{f.closing !== null ? ` · ${fmtMoney(f.closing, code, { compact: true })} at the end` : ""}
              </text>
            </g>
          );
        })}
        {model.carries.map((l) => {
          const share = Math.min(onShare(l.from), onShare(l.to));
          const d = ribbon(l.xa, l.xb, l.y0a, l.y0a + (l.y1a - l.y0a) * share, l.y0b, l.y0b + (l.y1b - l.y0b) * share);
          return (
            <g key={l.id}>
              {share < 1 && <path d={ribbon(l.xa, l.xb, l.y0a, l.y1a, l.y0b, l.y1b)} fill="none" stroke="var(--flow-carry)" strokeDasharray="3 3" opacity={0.5} />}
              {share > 0 && <path d={d} fill="var(--flow-carry)" opacity={0.6} style={{ ...anim, d: `path("${d}")` } as React.CSSProperties} />}
            </g>
          );
        })}
      </svg>
      {model.flows.length > 0 && model.flows.every((f) => f.sources.length === 0 && f.sinks.length === 0) && (
        <div className="absolute inset-0 grid place-items-center text-sm text-muted">{hidden.size > 0 ? "Everything is hidden. Use the chips above to show streams." : "Nothing flows yet. Add income and spending on the left."}</div>
      )}
      </div>
    </div>
  );
}
