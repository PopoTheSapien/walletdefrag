import { useEffect, useMemo, useRef, useState } from "react";
import type { PeriodKey, PeriodProjection, PlanVsActual, Project, Transaction } from "@walletdefrag/domain";
import { diffPeriods, periodLabel, periodOf, planVsActual, projectPeriod, runway, todayISO } from "@walletdefrag/domain";
import { LOCALE, fmtMoney } from "../lib/format";
import { cx } from "./ui";

interface Node { id: string; name: string; value: number; hue: number | null; y0: number; y1: number; itemId?: string; neg?: boolean; carry?: boolean; actual?: number }
interface Link { id: string; from: Node; to: Node; xa: number; xb: number; y0a: number; y1a: number; y0b: number; y1b: number; hue: number | null; neg?: boolean; carry?: boolean }
interface MonthFlow { p: PeriodKey; x0: number; proj: PeriodProjection; opening: number | null; closing: number | null; sources: Node[]; month: Node; sinks: Node[]; links: Link[]; carryOut: Node | null }

const NODE_W = 12, GAP = 8, PAD_Y = 26, SEG_W = 460;
const SRC_X = 0, MONTH_X = SEG_W * 0.42, SINK_X = SEG_W * 0.72; // within a segment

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

    const months = periods.map((p) => {
      const proj = projectPeriod(project, p);
      const opening = openingOf(p);
      const carriedIn = opening !== null && opening > 0 ? opening : 0;
      const available = carriedIn + proj.income;
      const total = Math.max(available, proj.expense);
      return { p, proj, opening, closing: balanceAtEnd(p), carriedIn, total, short: total - available, forward: total - proj.expense };
    });
    const usable = height - PAD_Y * 2;
    const maxTotal = Math.max(1, ...months.map((m) => m.total));
    const maxNodes = Math.max(1, ...months.map((m) => Math.max(m.proj.items.filter((i) => i.kind === "income" && i.amount > 0).length + 2, m.proj.byCategory.filter((c) => c.kind === "expense" && c.amount > 0).length + 1)));
    const scale = Math.max(0, usable - GAP * (maxNodes - 1)) / maxTotal;
    const hasActuals = (pva: PlanVsActual) => pva.actual.count > 0;

    const flows: MonthFlow[] = months.map((m, mi) => {
      const x0 = mi * SEG_W;
      const pva = planVsActual(project, txns, m.p);
      const act = hasActuals(pva) ? pva : null;
      // Sources: income on top, a shortfall in red, what was carried in at the bottom.
      const srcDefs: Omit<Node, "y0" | "y1">[] = m.proj.items.filter((ia) => ia.kind === "income" && ia.amount > 0).sort((a, b) => b.amount - a.amount)
        .map((ia) => ({ id: `${m.p}:s:${ia.itemId}`, name: item(ia.itemId)?.name ?? "Income", value: ia.amount, hue: cat(ia.categoryId)?.hue ?? 150, itemId: ia.itemId, actual: act?.items[ia.itemId]?.actual }));
      if (m.short > 0) srcDefs.push({ id: `${m.p}:short`, name: m.opening === null ? "Shortfall" : "Overdrawn", value: m.short, hue: null, neg: true });
      if (m.carriedIn > 0) srcDefs.push({ id: `${m.p}:in`, name: "Carried in", value: m.carriedIn, hue: null, carry: true });
      // Sinks: categories on top, what is carried forward at the bottom.
      const sinkDefs: Omit<Node, "y0" | "y1">[] = m.proj.byCategory.filter((c) => c.kind === "expense" && c.amount > 0).sort((a, b) => b.amount - a.amount)
        .map((c) => ({ id: `${m.p}:c:${c.categoryId}`, name: cat(c.categoryId)?.name ?? "Category", value: c.amount, hue: cat(c.categoryId)?.hue ?? 40, actual: act?.categories.find((x) => x.categoryId === c.categoryId && x.kind === "expense")?.actual }));
      if (m.forward > 0) sinkDefs.push({ id: `${m.p}:out`, name: m.opening === null ? "Left over" : "Carried forward", value: m.forward, hue: null, carry: true });
      // Everything hangs from the bottom so the carry river is flat across months.
      const stackUp = (defs: Omit<Node, "y0" | "y1">[]): Node[] => {
        let y = PAD_Y + usable; const out: Node[] = [];
        for (let i = defs.length - 1; i >= 0; i--) { const d = defs[i]!; const h = d.value * scale; out.unshift({ ...d, y0: y - h, y1: y }); y -= h + GAP; }
        return out;
      };
      const sources = stackUp(srcDefs), sinks = stackUp(sinkDefs);
      const monthH = m.total * scale;
      const month: Node = { id: `${m.p}:m`, name: periodLabel(m.p, LOCALE), value: m.total, hue: null, y0: PAD_Y + usable - monthH, y1: PAD_Y + usable };
      const links: Link[] = [];
      let y = month.y1;
      for (let i = sources.length - 1; i >= 0; i--) { const n = sources[i]!; const h = n.value * scale; links.push({ id: `${n.id}>m`, from: n, to: month, xa: x0 + SRC_X + NODE_W, xb: x0 + MONTH_X, y0a: n.y0, y1a: n.y1, y0b: y - h, y1b: y, hue: n.hue, neg: n.neg, carry: n.carry }); y -= h; }
      y = month.y1;
      for (let i = sinks.length - 1; i >= 0; i--) { const n = sinks[i]!; const h = n.value * scale; links.push({ id: `m>${n.id}`, from: month, to: n, xa: x0 + MONTH_X + NODE_W, xb: x0 + SINK_X, y0a: y - h, y1a: y, y0b: n.y0, y1b: n.y1, hue: n.hue, carry: n.carry }); y -= h; }
      const carryOut = sinks.find((n) => n.carry && m.opening !== null) ?? null;
      return { p: m.p, x0, proj: m.proj, opening: m.opening, closing: m.closing, sources, month, sinks, links, carryOut };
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

  // Keep the month on screen in view.
  useEffect(() => {
    const el = scrollRef.current?.querySelector<HTMLElement>(`[data-flow-month="${period}"]`);
    el?.scrollIntoView({ behavior: "smooth", inline: "center", block: "nearest" });
  }, [period]);

  if (width <= 0 || height <= 0) return null;
  const active = hover ?? (highlightId ? `s:${highlightId}` : null);
  const isActive = (id: string) => !!active && (id === active || id.endsWith(active));
  const linkOn = (l: Link) => !active || isActive(l.from.id) || isActive(l.to.id);
  const colour = (hue: number | null, neg?: boolean, carry?: boolean) => neg ? "var(--neg)" : carry ? "var(--accent)" : hue === null ? "var(--ink)" : `oklch(var(--flow-l) var(--flow-c) ${hue})`;
  const anim = { transition: "d 220ms cubic-bezier(.2,0,0,1), opacity 150ms" } as const;
  const H = height;

  const NodeRect = ({ n, x }: { n: Node; x: number }) => (
    <g onMouseEnter={() => setHover(n.id)} onMouseLeave={() => setHover(null)} onClick={() => { if (n.itemId && onPick) onPick(n.itemId); }} style={{ cursor: n.itemId ? "pointer" : "default" }}>
      <rect x={x} y={n.y0} width={NODE_W} height={Math.max(1, n.y1 - n.y0)} rx={3} fill={colour(n.hue, n.neg, n.carry)}
        opacity={active && !isActive(n.id) ? 0.45 : 1} style={{ transition: "opacity 150ms, y 220ms, height 220ms" }} />
      {n.actual !== undefined && n.value > 0 && (
        <rect x={x} y={n.y1 - Math.min(1, n.actual / n.value) * (n.y1 - n.y0)} width={NODE_W} height={Math.min(1, n.actual / n.value) * (n.y1 - n.y0)} rx={3} fill="var(--ink)" opacity={0.35} />
      )}
    </g>
  );
  const Label = ({ n, x, anchor }: { n: Node; x: number; anchor: "start" | "end" }) => {
    const h = n.y1 - n.y0;
    if (h < 7) return null;
    const cy = (n.y0 + n.y1) / 2;
    const two = h >= 26;
    return (
      <text x={x} y={two ? cy - 2 : cy + 4} textAnchor={anchor} fontSize={12} className="pointer-events-none" style={{ paintOrder: "stroke", stroke: "var(--bg)", strokeWidth: 3, strokeOpacity: 0.75 }}>
        <tspan className={cx("fill-[color:var(--ink)]", n.neg && "fill-[color:var(--neg)]", n.carry && "fill-[color:var(--accent)]")} fontWeight={500}>{n.name}</tspan>
        {two ? <tspan x={x} dy={14} className="fill-[color:var(--muted)] tnum" fontSize={11}>{fmtMoney(n.value, code, { compact: true })}</tspan>
             : <tspan className="fill-[color:var(--muted)] tnum" fontSize={11}> {fmtMoney(n.value, code, { compact: true })}</tspan>}
      </text>
    );
  };

  return (
    <div ref={scrollRef} className="relative overflow-x-auto overflow-y-hidden scroll-smooth" style={{ width, height }} data-testid="flow-view">
      <svg width={model.totalW} height={H} className="block">
        {model.flows.map((f) => {
          const selected = f.p === period;
          return (
            <g key={f.p} data-flow-month={f.p} data-testid="flow-month" aria-current={selected || undefined}>
              {/* Segment background; click to make this the month on screen. */}
              <rect x={f.x0 + 2} y={0} width={SEG_W - 4} height={H} rx={8} fill={selected ? "var(--accent)" : "transparent"} opacity={selected ? 0.06 : 0}
                onClick={() => onPickPeriod(f.p)} style={{ cursor: "pointer", transition: "opacity 180ms" }} />
              {f.links.map((l) => (
                <path key={l.id} d={ribbon(l.xa, l.xb, l.y0a, l.y1a, l.y0b, l.y1b)} fill={colour(l.hue, l.neg, l.carry)}
                  opacity={linkOn(l) ? (l.carry ? 0.4 : 0.72) : 0.12} style={{ ...anim, d: `path("${ribbon(l.xa, l.xb, l.y0a, l.y1a, l.y0b, l.y1b)}")` } as React.CSSProperties}
                  onMouseEnter={() => setHover(l.from.id.endsWith(":m") ? l.to.id : l.from.id)} onMouseLeave={() => setHover(null)} />
              ))}
              {f.sources.map((n) => <NodeRect key={n.id} n={n} x={f.x0 + SRC_X} />)}
              <NodeRect n={f.month} x={f.x0 + MONTH_X} />
              {f.sinks.map((n) => <NodeRect key={n.id} n={n} x={f.x0 + SINK_X} />)}
              {f.sources.map((n) => <Label key={n.id} n={n} x={f.x0 + SRC_X + NODE_W + 6} anchor="start" />)}
              {f.sinks.map((n) => <Label key={n.id} n={n} x={f.x0 + SINK_X + NODE_W + 6} anchor="start" />)}
              <text x={f.x0 + MONTH_X + NODE_W / 2} y={f.month.y0 - 10} textAnchor="middle" fontSize={12} fontWeight={600} className={cx("pointer-events-none", selected ? "fill-[color:var(--accent)]" : "fill-[color:var(--ink)]")}>{periodLabel(f.p, LOCALE)}</text>
              <text x={f.x0 + MONTH_X + NODE_W / 2} y={f.month.y1 + 14} textAnchor="middle" fontSize={10} className="fill-[color:var(--muted)] tnum pointer-events-none">
                {fmtMoney(f.proj.income, code, { compact: true })} in · {fmtMoney(f.proj.expense, code, { compact: true })} out{f.closing !== null ? ` · ${fmtMoney(f.closing, code, { compact: true })} at the end` : ""}
              </text>
            </g>
          );
        })}
        {model.carries.map((l) => (
          <path key={l.id} d={ribbon(l.xa, l.xb, l.y0a, l.y1a, l.y0b, l.y1b)} fill="var(--accent)" opacity={0.4} style={anim} />
        ))}
      </svg>
      {model.flows.length > 0 && model.flows.every((f) => f.sources.length === 0 && f.sinks.length === 0) && (
        <div className="absolute inset-0 grid place-items-center text-sm text-muted">Nothing flows yet. Add income and spending on the left.</div>
      )}
    </div>
  );
}
