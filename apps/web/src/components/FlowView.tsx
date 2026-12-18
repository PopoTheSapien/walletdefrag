import { useMemo, useState } from "react";
import type { PeriodProjection, PlanVsActual, Project } from "@walletdefrag/domain";
import { LOCALE, fmtMoney } from "../lib/format";
import { periodLabel } from "@walletdefrag/domain";
import { cx } from "./ui";

interface Node { id: string; name: string; value: number; hue: number | null; y0: number; y1: number; itemId?: string; dashed?: boolean; neg?: boolean; carry?: boolean; actual?: number }
interface Link { from: Node; to: Node; y0a: number; y1a: number; y0b: number; y1b: number; hue: number | null; neg?: boolean; carry?: boolean }

const NODE_W = 12, GAP = 10, PAD_Y = 18;

function stack(nodes: Omit<Node, "y0" | "y1">[], scale: number, top: number): Node[] {
  let y = top;
  return nodes.map((n) => { const h = n.value * scale; const out = { ...n, y0: y, y1: y + h }; y += h + GAP; return out; });
}

/** Where the money flows: sources on the left, the month in the middle, where it goes on the right.
 *  Ribbon width is amount; a shortfall arrives as a red source and leaves as a red "short" on the right. */
/** `opening` is the balance carried in from the month before (null when unknown, e.g. months before today). */
export function FlowView({ project, proj, actuals, width, height, highlightId, onPick, opening = null }: {
  project: Project; proj: PeriodProjection; actuals: PlanVsActual | null; width: number; height: number; highlightId?: string | null; onPick?: (itemId: string) => void; opening?: number | null;
}) {
  const [hover, setHover] = useState<string | null>(null);
  const code = project.currency;
  const hasActuals = !!actuals && actuals.actual.count > 0;

  const model = useMemo(() => {
    const cat = (id: string) => project.categories.find((c) => c.id === id);
    const item = (id: string) => project.items.find((i) => i.id === id);
    // Month on month: what was carried in arrives on the left, what is carried forward leaves on the right.
    const carriedIn = opening !== null && opening > 0 ? opening : 0;
    const left: Omit<Node, "y0" | "y1">[] = [];
    if (carriedIn > 0) left.push({ id: "in", name: "Carried in", value: carriedIn, hue: null, carry: true });
    left.push(...proj.items.filter((ia) => ia.kind === "income" && ia.amount > 0).sort((a, b) => b.amount - a.amount)
      .map((ia) => ({ id: `s:${ia.itemId}`, name: item(ia.itemId)?.name ?? "Income", value: ia.amount, hue: cat(ia.categoryId)?.hue ?? 150, itemId: ia.itemId, actual: actuals?.items[ia.itemId]?.actual })));
    const available = carriedIn + proj.income;
    const total = Math.max(available, proj.expense);
    const short = total - available;
    if (short > 0) left.push({ id: "short", name: opening === null ? "Shortfall" : "Overdrawn", value: short, hue: null, neg: true });
    const right: Omit<Node, "y0" | "y1">[] = proj.byCategory.filter((c) => c.kind === "expense" && c.amount > 0).sort((a, b) => b.amount - a.amount)
      .map((c) => ({ id: `c:${c.categoryId}`, name: cat(c.categoryId)?.name ?? "Category", value: c.amount, hue: cat(c.categoryId)?.hue ?? 40, actual: actuals?.categories.find((x) => x.categoryId === c.categoryId && x.kind === "expense")?.actual }));
    const forward = total - proj.expense;
    if (forward > 0) right.push(opening === null
      ? { id: "left", name: "Left over", value: forward, hue: 150, dashed: true }
      : { id: "out", name: "Carried forward", value: forward, hue: null, carry: true });
    const usable = height - PAD_Y * 2;
    const scale = total > 0 ? Math.min(
      (usable - GAP * Math.max(0, left.length - 1)) / Math.max(1, left.reduce((t, n) => t + n.value, 0)),
      (usable - GAP * Math.max(0, right.length - 1)) / Math.max(1, right.reduce((t, n) => t + n.value, 0)),
      usable / total,
    ) : 0;
    const L = stack(left, scale, PAD_Y + (usable - (left.reduce((t, n) => t + n.value, 0) * scale + GAP * Math.max(0, left.length - 1))) / 2);
    const R = stack(right, scale, PAD_Y + (usable - (right.reduce((t, n) => t + n.value, 0) * scale + GAP * Math.max(0, right.length - 1))) / 2);
    const midH = total * scale;
    const M: Node = { id: "month", name: proj.period, value: total, hue: null, y0: PAD_Y + (usable - midH) / 2, y1: PAD_Y + (usable + midH) / 2 };
    const links: Link[] = [];
    let y = M.y0;
    for (const n of L) { const h = n.value * scale; links.push({ from: n, to: M, y0a: n.y0, y1a: n.y1, y0b: y, y1b: y + h, hue: n.hue, neg: n.neg, carry: n.carry }); y += h; }
    y = M.y0;
    for (const n of R) { const h = n.value * scale; links.push({ from: M, to: n, y0a: y, y1a: y + h, y0b: n.y0, y1b: n.y1, hue: n.hue, carry: n.carry }); y += h; }
    return { L, R, M, links, total };
  }, [project, proj, actuals, height, opening]);

  if (width <= 0 || height <= 0 || model.total <= 0) return null;
  const xL = 0, xM = width / 2 - NODE_W / 2, xR = width - NODE_W;
  const path = (xa: number, xb: number, l: Link) => {
    const mx = (xa + xb) / 2;
    return `M${xa},${l.y0a} C${mx},${l.y0a} ${mx},${l.y0b} ${xb},${l.y0b} L${xb},${l.y1b} C${mx},${l.y1b} ${mx},${l.y1a} ${xa},${l.y1a} Z`;
  };
  const active = hover ?? (highlightId ? `s:${highlightId}` : null);
  const linkOn = (l: Link) => !active || l.from.id === active || l.to.id === active || (active === "month");
  const colour = (hue: number | null, neg?: boolean, carry?: boolean) => neg ? "var(--neg)" : carry ? "var(--accent)" : hue === null ? "var(--ink)" : `oklch(var(--flow-l) var(--flow-c) ${hue})`;
  // Paths transition on `d`, so scrubbing months makes the ribbons flow rather than jump.
  const anim = { transition: "d 220ms cubic-bezier(.2,0,0,1), opacity 150ms" } as const;
  const NodeRect = ({ n, x }: { n: Node; x: number }) => (
    <g onMouseEnter={() => setHover(n.id)} onMouseLeave={() => setHover(null)} onClick={() => { if (n.itemId && onPick) onPick(n.itemId); }} style={{ cursor: n.itemId ? "pointer" : "default" }}>
      <rect x={x} y={n.y0} width={NODE_W} height={Math.max(1, n.y1 - n.y0)} rx={3} fill={n.dashed ? "none" : colour(n.hue, n.neg, n.carry)} stroke={n.dashed ? "var(--pos)" : "none"} strokeDasharray={n.dashed ? "3 3" : undefined}
        opacity={active && active !== n.id && !(active === "month") ? 0.4 : 1} style={{ transition: "opacity 150ms, y 220ms cubic-bezier(.2,0,0,1), height 220ms cubic-bezier(.2,0,0,1)" }} />
      {hasActuals && n.actual !== undefined && n.value > 0 && (
        <rect x={x} y={n.y1 - Math.min(1, n.actual / n.value) * (n.y1 - n.y0)} width={NODE_W} height={Math.min(1, n.actual / n.value) * (n.y1 - n.y0)} rx={3} fill="var(--ink)" opacity={0.35} />
      )}
    </g>
  );
  const label = (n: Node, x: number, anchor: "start" | "end") => {
    const h = n.y1 - n.y0;
    const cy = (n.y0 + n.y1) / 2;
    const two = h >= 26;
    return (
      <text key={n.id} x={x} y={two ? cy - 2 : cy + 4} textAnchor={anchor} fontSize={12} className="pointer-events-none" style={{ paintOrder: "stroke", stroke: "var(--bg)", strokeWidth: 3, strokeOpacity: 0.7 }}>
        <tspan className={cx("fill-[color:var(--ink)]", n.neg && "fill-[color:var(--neg)]", n.carry && "fill-[color:var(--accent)]")} fontWeight={500}>{n.name}</tspan>
        {two ? <tspan x={x} dy={14} className="fill-[color:var(--muted)] tnum" fontSize={11}>{fmtMoney(n.value, code, { compact: true })}</tspan>
             : <tspan className="fill-[color:var(--muted)] tnum" fontSize={11}> {fmtMoney(n.value, code, { compact: true })}</tspan>}
      </text>
    );
  };

  return (
    <svg width={width} height={height} className="block overflow-visible" data-testid="flow-view">
      {model.links.map((l, i) => (
        <path key={`${l.from.id}>${l.to.id}`} d={l.from.id === "month" ? path(xM + NODE_W, xR, l) : path(xL + NODE_W, xM, l)} fill={colour(l.hue, l.neg, l.carry)}
          opacity={linkOn(l) ? (l.carry ? 0.45 : 0.72) : 0.12} style={{ ...anim, d: `path("${l.from.id === "month" ? path(xM + NODE_W, xR, l) : path(xL + NODE_W, xM, l)}")` } as React.CSSProperties}
          onMouseEnter={() => setHover(l.from.id === "month" ? l.to.id : l.from.id)} onMouseLeave={() => setHover(null)} />
      ))}
      {model.L.map((n) => <NodeRect key={n.id} n={n} x={xL} />)}
      <NodeRect n={model.M} x={xM} />
      {model.R.map((n) => <NodeRect key={n.id} n={n} x={xR} />)}
      {model.L.map((n) => label(n, xL + NODE_W + 8, "start"))}
      {model.R.map((n) => label(n, xR - 8, "end"))}
      <text x={xM + NODE_W / 2} y={model.M.y0 - 6} textAnchor="middle" fontSize={11} className="fill-[color:var(--muted)] tnum pointer-events-none">
        {fmtMoney(proj.income, code, { compact: true })} in · {fmtMoney(proj.expense, code, { compact: true })} out
      </text>
      <text x={xM + NODE_W / 2} y={model.M.y1 + 14} textAnchor="middle" fontSize={11} className="fill-[color:var(--muted)] tnum pointer-events-none">
        {opening !== null ? `${fmtMoney(opening, code, { compact: true })} in hand at the start · ${fmtMoney(opening + proj.surplus, code, { compact: true })} at the end` : periodLabel(proj.period, LOCALE)}
      </text>
    </svg>
  );
}
