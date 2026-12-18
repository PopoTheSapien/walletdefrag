import { useEffect, useMemo, useRef, useState } from "react";
import type { PeriodKey, PeriodProjection, PlanVsActual, Project, Transaction } from "@walletdefrag/domain";
import { diffPeriods, periodLabel, periodOf, planVsActual, projectPeriod, runway, todayISO } from "@walletdefrag/domain";
import { LOCALE, fmtMoney } from "../lib/format";
import { Popover, cx } from "./ui";
import { Plus } from "lucide-react";
import { OneOffForm } from "./OneOffForm";
import { useStore } from "../store/useStore";

interface Node { id: string; name: string; value: number; hue: number | null; y0: number; y1: number; itemId?: string; neg?: boolean; carry?: boolean; actual?: number; capped?: boolean }
interface Link { id: string; from: Node; to: Node; xa: number; xb: number; y0a: number; y1a: number; y0b: number; y1b: number; hue: number | null; neg?: boolean; carry?: boolean }
interface MonthFlow { p: PeriodKey; x0: number; proj: PeriodProjection; opening: number | null; closing: number | null; sources: Node[]; month: Node; sinks: Node[]; links: Link[]; carryOut: Node | null; splitY: number }

const NODE_W = 8, GAP = 8, PAD_Y = 30;
// Within a segment: a label gutter, the sources, a run of ribbons, the month bar, a run of ribbons, the sinks, a label gutter.
const L_GUT = 108, RUN = 128, R_GUT = 124;
/** Height of the carried-forward band on the way out of a month. */
const CARRY_OUT_H = 12;
/** The thinnest a stream is drawn, so a small amount still shows. */
const MIN_H = 3;
const SRC_X = L_GUT, MONTH_X = SRC_X + NODE_W + RUN, SINK_X = MONTH_X + NODE_W + RUN, SEG_W = SINK_X + NODE_W + R_GUT;

/** A band from one node to the next. `ease` is where the control points sit across the run: 0.5 is the usual
 *  S-curve; nearer 1/3 gives a gentler, steadier slope for long climbs such as the carry between months. */
function ribbon(xa: number, xb: number, y0a: number, y1a: number, y0b: number, y1b: number, ease = 0.5): string {
  const c1 = xa + (xb - xa) * ease, c2 = xb - (xb - xa) * ease;
  return `M${xa},${y0a} C${c1},${y0a} ${c2},${y0b} ${xb},${y0b} L${xb},${y1b} C${c2},${y1b} ${c1},${y1a} ${xa},${y1a} Z`;
}

/** The money river: every month of the plan side by side, scrolling sideways. Income joins from above, spending
 *  leaves from above, and what is carried forward runs along the bottom straight into the next month as what is
 *  carried in. One vertical scale for all months, so the same amount is the same height everywhere. */
export function FlowView({ project, txns, periods, period, onPickPeriod, width, height, coverLeft = 0, highlightId, onPick }: {
  project: Project; txns: readonly Transaction[]; periods: PeriodKey[]; period: PeriodKey; onPickPeriod: (p: PeriodKey) => void;
  width: number; height: number; coverLeft?: number; highlightId?: string | null; onPick?: (itemId: string) => void;
}) {
  const [hover, setHover] = useState<string | null>(null);
  const [pt, setPt] = useState<{ x: number; y: number } | null>(null);
  const hoverMonth = pt ? periods[Math.floor(pt.x / SEG_W)] ?? null : null;
  const [menuFor, setMenuFor] = useState<PeriodKey | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const setFlowWindow = useStore((s) => s.setFlowWindow);
  const startOneOff = useStore((s) => s.startOneOff);
  const cancelDraft = useStore((s) => s.cancelDraft);
  const quick = useStore((s) => s.quick);
  // One quick one-off at a time; closing it without adding drops the draft, as a calendar's quick event does.
  const openOneOff = (p: PeriodKey) => { startOneOff(p, "expense"); setMenuFor(p); };
  const closeOneOff = () => { if (useStore.getState().quick) cancelDraft(); setMenuFor(null); };
  useEffect(() => { if (!quick) setMenuFor(null); }, [quick]);
  // Centred in the free part of the pane; never starting under the cards. Scrolling then slides it under them.
  const totalW = periods.length * SEG_W;
  const leftPad = Math.max(coverLeft, Math.floor((width - totalW) / 2));
  // Tell the view finder which months are on screen.
  const report = () => {
    const el = scrollRef.current; if (!el || periods.length === 0) return;
    // Months under the cards on the left do not count as on screen.
    const a = Math.max(0, Math.floor((el.scrollLeft + coverLeft + 24 - leftPad) / SEG_W));
    const b = Math.min(periods.length - 1, Math.floor((el.scrollLeft + el.clientWidth - 24 - leftPad) / SEG_W));
    setFlowWindow({ from: periods[Math.min(a, b)]!, to: periods[Math.max(a, b)]! });
  };
  useEffect(() => { report(); return () => setFlowWindow(null); }, [width, periods, coverLeft]); // eslint-disable-line react-hooks/exhaustive-deps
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

    // Only what is switched on is laid out, so turning something off closes its gap and the rest re-flow.
    const months = periods.map((p) => {
      const proj = projectPeriod(project, p);
      const opening = openingOf(p);
      const carriedIn = opening !== null && opening > 0 ? opening : 0;
      const available = carriedIn + proj.income;
      const total = Math.max(available, proj.expense);
      return { p, proj, opening, closing: balanceAtEnd(p), carriedIn, total, short: total - available, forward: total - proj.expense };
    });
    const usable = height - PAD_Y * 2 - 12;
    // Linear: a stream's height is in true proportion to its amount, one scale for every month. A balance carried
    // in, an overdraft or a one-off can dwarf a month's usual flows, so nothing is drawn taller than the cap
    // and cut with a break; its readout still gives the full amount.
    // The cap sits just above a typical month (as on the strip), so one bonus or a big balance cannot flatten the rest.
    const sizes = months.map((m) => Math.max(m.proj.income, m.proj.expense)).filter((v) => v > 0).sort((a, b) => a - b);
    const typical = sizes[Math.floor((sizes.length - 1) * 0.9)] ?? 1;
    const cap = Math.max(1, typical * 1.25);
    const f = (v: number) => (v > 0 ? v : 0);
    const fc = (v: number) => f(Math.min(v, cap));
    // Fixed order, never re-sorted: items as they stand in the project, categories as they stand in the project.
    const itemRank = new Map(project.items.map((i, k) => [i.id, k]));
    const catRank = new Map(project.categories.map((c, k) => [c.id, k]));
    const incomesOf = (m: (typeof months)[number]) => m.proj.items.filter((i) => i.kind === "income" && i.amount > 0).sort((x, y) => (itemRank.get(x.itemId) ?? 0) - (itemRank.get(y.itemId) ?? 0));
    const catsOf = (m: (typeof months)[number]) => m.proj.byCategory.filter((c) => c.kind === "expense" && c.amount > 0).sort((x, y) => (catRank.get(x.categoryId) ?? 0) - (catRank.get(y.categoryId) ?? 0));
    // The cascade: a month bar is its inflows stacked on top of its outflows, so the scale fits both zones.
    let scale = Infinity;
    for (const m of months) {
      const src = [...incomesOf(m).map((i) => fc(i.amount)), ...(m.carriedIn > 0 ? [fc(m.carriedIn)] : []), ...(m.short > 0 ? [fc(m.short)] : [])];
      const snk = catsOf(m).map((c) => fc(c.amount));
      const units = src.reduce((t, u) => t + u, 0) + snk.reduce((t, u) => t + u, 0);
      // Carried forward is a slim fixed band, not scaled: it takes its pixels off the top.
      const gaps = GAP * Math.max(0, src.length + snk.length - (m.forward > 0 ? 0 : 1)) + (m.forward > 0 ? CARRY_OUT_H : 0);
      if (units > 0) scale = Math.min(scale, Math.max(0, usable - gaps) / units);
    }
    if (!Number.isFinite(scale)) scale = 0;
    const hOf = (v: number) => (v > 0 ? Math.max(MIN_H, f(v) * scale) : 0);
    // What leaves for next month is drawn slim here and opens to full size as it arrives as "Carried in".
    const hDef = (d: Omit<Node, "y0" | "y1">) => (d.carry && d.id.endsWith(":out") ? Math.min(hOf(d.value), CARRY_OUT_H) : d.capped ? hOf(cap) : hOf(d.value));
    const hasActuals = (pva: PlanVsActual) => pva.actual.count > 0;

    const flows: MonthFlow[] = months.map((m, mi) => {
      const x0 = mi * SEG_W;
      const pva = planVsActual(project, txns, m.p);
      const act = hasActuals(pva) ? pva : null;
      // Inflows in fixed order, then what was carried in, then any shortfall.
      const srcDefs: Omit<Node, "y0" | "y1">[] = incomesOf(m)
        .map((ia) => ({ id: `${m.p}:s:${ia.itemId}`, name: item(ia.itemId)?.name ?? "Income", value: ia.amount, hue: cat(ia.categoryId)?.hue ?? 150, itemId: ia.itemId, actual: act?.items[ia.itemId]?.actual, capped: ia.amount > cap }));
      if (m.carriedIn > 0) srcDefs.push({ id: `${m.p}:in`, name: "Carried in", value: m.carriedIn, hue: null, carry: true, capped: m.carriedIn > cap });
      if (m.short > 0) srcDefs.push({ id: `${m.p}:short`, name: m.opening === null ? "Shortfall" : "Overdrawn", value: m.short, hue: null, neg: true, capped: m.short > cap });
      // Outflows in fixed order, then what is carried forward.
      const sinkDefs: Omit<Node, "y0" | "y1">[] = catsOf(m)
        .map((c) => ({ id: `${m.p}:c:${c.categoryId}`, name: cat(c.categoryId)?.name ?? "Category", value: c.amount, hue: cat(c.categoryId)?.hue ?? 40, actual: act?.categories.find((x) => x.categoryId === c.categoryId && x.kind === "expense")?.actual, capped: c.amount > cap }));
      if (m.forward > 0) sinkDefs.push({ id: `${m.p}:out`, name: m.opening === null ? "Left over" : "Carried forward", value: m.forward, hue: null, carry: true });
      // Stack: inflow zone, then outflow zone, centred in the height. Side nodes sit level with their slot on the bar.
      const defs = [...srcDefs, ...sinkDefs];
      const stackH = defs.reduce((t, d) => t + hDef(d), 0) + GAP * Math.max(0, defs.length - 1);
      const top = PAD_Y + Math.max(0, (height - PAD_Y * 2 - stackH) / 2);
      let y = top;
      const sources: Node[] = srcDefs.map((d) => { const h = hDef(d); const n = { ...d, y0: y, y1: y + h }; y += h + GAP; return n; });
      const splitY = y;
      const sinks: Node[] = sinkDefs.map((d) => { const h = hDef(d); const n = { ...d, y0: y, y1: y + h }; y += h + GAP; return n; });
      const barBottom = Math.max(y - GAP, top + 8);
      const month: Node = { id: `${m.p}:m`, name: periodLabel(m.p, LOCALE), value: m.total, hue: null, y0: top, y1: barBottom };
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
  }, [project, txns, periods, height, now]);

  // Keep the chosen month in view: centred in the part of the pane the cards do not cover.
  useEffect(() => {
    const el = scrollRef.current; const i = periods.indexOf(period);
    if (!el || i < 0) return;
    const free = el.clientWidth - coverLeft;
    const left = leftPad + i * SEG_W + SEG_W / 2 - (coverLeft + free / 2);
    el.scrollTo({ left: Math.max(0, Math.min(left, el.scrollWidth - el.clientWidth)), behavior: "smooth" });
  }, [period, coverLeft, leftPad]); // eslint-disable-line react-hooks/exhaustive-deps

  // The readout under the pointer: which stream, how much, what share of the month.
  const readout = useMemo(() => {
    if (!hover) return null;
    for (const f of model.flows) {
      const n = [...f.sources, f.month, ...f.sinks].find((x) => x.id === hover);
      if (!n) continue;
      const inflow = f.sources.includes(n);
      const total = f.month.value;
      const pct = n === f.month || total <= 0 ? null : Math.round((n.value / total) * 100);
      return { f, n, inflow, pct };
    }
    return null;
  }, [hover, model]);

  if (width <= 0 || height <= 0) return null;
  const active = hover ?? (highlightId ? `s:${highlightId}` : null);
  const isActive = (id: string) => !!active && (id === active || id.endsWith(active));
  const linkOn = (l: Link) => !active || isActive(l.from.id) || isActive(l.to.id);
  const tone = (hue: number | null, neg?: boolean, carry?: boolean) => neg ? "var(--neg)" : carry ? "var(--flow-carry)" : hue === null ? "var(--flow-mid)" : `oklch(var(--flow-l) var(--flow-c) ${hue})`;
  const anim = { transition: "d 220ms cubic-bezier(.2,0,0,1), opacity 200ms" } as const;
  const H = height;
  const gid = (l: Link) => `fg-${l.id.replace(/[^a-zA-Z0-9]/g, "_")}`;

  const NodeRect = ({ n, x, bar }: { n: Node; x: number; bar?: boolean }) => {
    const h = Math.max(2, n.y1 - n.y0);
    return (
      <g data-testid={bar ? "flow-bar" : "flow-node"} onMouseEnter={() => setHover(n.id)} onClick={() => { if (n.itemId && onPick) onPick(n.itemId); }} style={{ cursor: n.itemId ? "pointer" : "default" }}>
        <rect x={x} y={n.y0} width={NODE_W} height={h} rx={Math.min(NODE_W / 2, h / 2)} fill={bar ? "var(--flow-bar)" : tone(n.hue, n.neg, n.carry)}
          opacity={active && !isActive(n.id) ? 0.6 : 1} style={{ transition: "opacity 200ms, y 220ms, height 220ms" }} />
        {/* Taller than the scale allows: a break across the band, as on the strip. */}
        {n.capped && (() => { const m = (n.y0 + n.y1) / 2; return <path d={`M${x - 3},${m + 2} L${x + 34},${m - 5} L${x + 34},${m - 1} L${x - 3},${m + 6} Z`} fill="var(--bg)" className="pointer-events-none" data-testid="flow-break" />; })()}
        {n.actual !== undefined && n.value > 0 && (
          <rect x={x + 2} y={n.y1 - Math.min(1, n.actual / n.value) * h} width={NODE_W - 4} height={Math.min(1, n.actual / n.value) * h} rx={(NODE_W - 4) / 2} fill="var(--ink)" opacity={0.4} />
        )}
      </g>
    );
  };
  // Labels: each wants the middle of its stream; crowded ones are nudged apart (down, then back up if they run
  // off the bottom) and a hairline ties a moved label to its stream. Every stream keeps its name.
  const placeLabels = (nodes: Node[]) => {
    const L = nodes.map((n) => { const two = n.y1 - n.y0 >= 28; const lh = two ? 28 : 14; return { n, two, lh, y: (n.y0 + n.y1) / 2 - lh / 2 }; });
    for (let k = 1; k < L.length; k++) L[k]!.y = Math.max(L[k]!.y, L[k - 1]!.y + L[k - 1]!.lh + 2);
    const bottom = H - 26;
    for (let k = L.length - 1; k >= 0; k--) {
      const lim = k === L.length - 1 ? bottom : L[k + 1]!.y - 2;
      if (L[k]!.y + L[k]!.lh > lim) L[k]!.y = lim - L[k]!.lh;
    }
    return L;
  };
  const Labels = ({ nodes, x, anchor }: { nodes: Node[]; x: number; anchor: "start" | "end" }) => (
    <>
      {placeLabels(nodes).map(({ n, two, lh, y }) => {
        const cy = (n.y0 + n.y1) / 2, ly = y + lh / 2, moved = Math.abs(ly - cy) > 3;
        const tx = anchor === "end" ? x - (moved ? 10 : 0) : x + (moved ? 10 : 0);
        return (
          <g key={n.id} className="pointer-events-none">
            {moved && <path d={`M${x + (anchor === "end" ? 6 : -6)},${cy} L${anchor === "end" ? x - 6 : x + 6},${ly}`} stroke="var(--muted)" strokeOpacity={0.5} fill="none" />}
            <text x={tx} y={two ? y + 11 : y + 11} textAnchor={anchor} fontSize={12}>
              <tspan className={cx("fill-[color:var(--ink)]", n.neg && "fill-[color:var(--neg)]")} fontWeight={500}>{n.name}</tspan>
              {two ? <tspan x={tx} dy={14} className="fill-[color:var(--muted)] tnum" fontSize={11}>{fmtMoney(n.value, code, { compact: true })}</tspan>
                   : <tspan className="fill-[color:var(--muted)] tnum" fontSize={11}> {fmtMoney(n.value, code, { compact: true })}</tspan>}
            </text>
          </g>
        );
      })}
    </>
  );


  return (
    <div className="flex flex-col" style={{ width, height }} data-testid="flow-view">
      <div ref={scrollRef} className="relative overflow-x-auto overflow-y-hidden scroll-smooth scroll-x flex-1 min-h-0" onScroll={report}>
      <div className="relative" style={{ width: model.totalW, height: H, marginLeft: leftPad }}>
      <svg width={model.totalW} height={H} className="block" onMouseLeave={() => { setHover(null); setPt(null); }}
        onMouseMove={(e) => { const r = e.currentTarget.getBoundingClientRect(); setPt({ x: e.clientX - r.left, y: e.clientY - r.top }); }}>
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
                const d = ribbon(l.xa, l.xb, l.y0a, l.y1a, l.y0b, l.y1b);
                return (
                  <g key={l.id} onMouseEnter={() => setHover(side.id)}>
                    <path d={d} fill={`url(#${gid(l)})`} opacity={linkOn(l) ? (l.carry ? 0.6 : 0.8) : 0.3} style={{ ...anim, d: `path("${d}")` } as React.CSSProperties} />
                  </g>
                );
              })}
              {f.sources.map((n) => <NodeRect key={n.id} n={n} x={f.x0 + SRC_X} />)}
              <NodeRect n={f.month} x={f.x0 + MONTH_X} bar />
              <line x1={f.x0 + MONTH_X - 3} x2={f.x0 + MONTH_X + NODE_W + 3} y1={f.splitY - GAP / 2} y2={f.splitY - GAP / 2} stroke="var(--bg)" strokeWidth={2} className="pointer-events-none" />
              {f.sinks.map((n) => <NodeRect key={n.id} n={n} x={f.x0 + SINK_X} />)}
              <Labels nodes={f.sources} x={f.x0 + SRC_X - 8} anchor="end" />
              <Labels nodes={f.sinks} x={f.x0 + SINK_X + NODE_W + 8} anchor="start" />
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
          const d = ribbon(l.xa, l.xb, l.y0a, l.y1a, l.y0b, l.y1b, 0.36);
          return <path key={l.id} d={d} fill="var(--flow-carry)" opacity={0.6} style={{ ...anim, d: `path("${d}")` } as React.CSSProperties} />;
        })}
      </svg>
      {model.flows.filter((f) => f.p === period || f.p === hoverMonth || f.p === menuFor).map((f) => (
        <div key={`add-${f.p}`} className="absolute" style={{ left: f.x0 + SEG_W - 118, top: 6, animation: "fade-in 160ms" }}>
          <Popover open={menuFor === f.p} onClose={closeOneOff} align="end" width={348}
            trigger={
              <button type="button" className={cx("ctl ctl-sm flex items-center gap-1 text-xs whitespace-nowrap", menuFor === f.p && "is-open")}
                onClick={() => (menuFor === f.p ? closeOneOff() : openOneOff(f.p))}
                title={`Add a one-off in ${periodLabel(f.p, LOCALE)}`} aria-expanded={menuFor === f.p} data-testid="flow-one-off">
                <Plus size={13} className={menuFor === f.p ? "text-accent" : "text-muted"} />One-off
              </button>
            }>
            <OneOffForm onDone={() => setMenuFor(null)} />
          </Popover>
        </div>
      ))}
      {readout && pt && (() => {
        const { f, n, inflow, pct } = readout;
        const el = scrollRef.current;
        const visibleRight = (el?.scrollLeft ?? 0) + (el?.clientWidth ?? width) - leftPad;
        const flip = pt.x + 230 > visibleRight;
        return (
          <div className="card absolute z-10 pointer-events-none px-2.5 py-1.5 text-xs whitespace-nowrap shadow-[var(--shadow)]" data-testid="flow-readout"
            style={{ left: flip ? pt.x - 14 : pt.x + 14, top: Math.min(pt.y + 14, H - 70), transform: flip ? "translateX(-100%)" : undefined }}>
            <div className="flex items-center gap-1.5 font-medium text-ink">
              {n.hue !== null || n.carry || n.neg ? <i className="inline-block w-2 h-2 rounded-[2px]" style={{ background: tone(n.hue, n.neg, n.carry) }} /> : null}
              {n.name}{n === f.month ? "" : ` · ${periodLabel(f.p, LOCALE)}`}
            </div>
            {n === f.month ? (
              <div className="tnum text-muted mt-0.5">{fmtMoney(f.proj.income, code, { compact: true })} in · {fmtMoney(f.proj.expense, code, { compact: true })} out{f.closing !== null ? ` · ${fmtMoney(f.closing, code, { compact: true })} at the end` : ""}</div>
            ) : (
              <div className="tnum text-muted mt-0.5">
                <span className={cx("font-semibold", n.neg ? "text-neg" : "text-ink")}>{fmtMoney(n.value, code, { compact: true })}</span>
                {pct !== null && <span> · {pct}%</span>}
                {n.actual !== undefined && <span> · so far {fmtMoney(n.actual, code, { compact: true })}</span>}
              </div>
            )}
          </div>
        );
      })()}
      </div>
      {model.flows.length > 0 && model.flows.every((f) => f.sources.length === 0 && f.sinks.length === 0) && (
        <div className="absolute inset-0 grid place-items-center text-sm text-muted">Nothing flows yet. Add income and spending on the left.</div>
      )}
      </div>
    </div>
  );
}
