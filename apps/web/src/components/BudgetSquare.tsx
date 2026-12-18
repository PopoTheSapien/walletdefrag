import { useMemo, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import type { PeriodProjection, PlanVsActual, Project } from "@walletdefrag/domain";
import { fmtMoney } from "../lib/format";
import { cx } from "./ui";
import { buildTree, layoutTree, type LaidNode, type View } from "../lib/treemap";

const EASE = [0.2, 0, 0, 1] as const;

function fit(text: string, width: number, px = 6.6): string {
  const max = Math.floor(width / px);
  if (max <= 0) return "";
  return text.length <= max ? text : max <= 1 ? "" : text.slice(0, max - 1) + "…";
}

function fillRatio(node: LaidNode, actuals: PlanVsActual | null | undefined): number | null {
  if (!actuals || actuals.actual.count === 0) return null;
  const d = node.data;
  if (d.type === "free") return node.value ? actuals.unplannedExpense / node.value : null;
  if (!d.itemId || node.children) return null;
  const ia = actuals.items[d.itemId];
  if (!ia || ia.planned <= 0) return null;
  return ia.actual / ia.planned;
}

export function BudgetSquare({ project, proj, view, size, highlightId, onPick, actuals }: {
  project: Project; proj: PeriodProjection; view: View; size: number; highlightId?: string | null; onPick?: (itemId: string) => void; actuals?: PlanVsActual | null;
}) {
  const reduce = useReducedMotion();
  const nodes = useMemo(() => (size > 0 ? layoutTree(buildTree(project, proj, view), size) : []), [project, proj, view, size]);
  const total = view === "expense" ? Math.max(proj.expense, proj.income) : view === "income" ? proj.income : proj.income + Math.max(proj.expense, proj.income);
  const [hover, setHover] = useState<LaidNode | null>(null);
  const [mouse, setMouse] = useState({ x: 0, y: 0 });
  const short = view === "expense" && proj.surplus < 0;
  const t = reduce ? { duration: 0 } : { duration: 0.2, ease: EASE };
  if (size <= 0) return null;

  return (
    <div className="relative" style={{ width: size, height: size }}
      onMouseMove={(e) => { const r = e.currentTarget.getBoundingClientRect(); setMouse({ x: e.clientX - r.left, y: e.clientY - r.top }); }}>
      <svg width={size} height={size} className="block overflow-visible" data-testid="budget-square" data-view={view}>
        <rect x={0.5} y={0.5} width={size - 1} height={size - 1} rx={8} fill="none" stroke={short ? "var(--neg)" : "var(--border)"} strokeWidth={short ? 2 : 1} />
        <AnimatePresence initial={false}>
          {nodes.map((n) => (
            <Block key={n.data.id} node={n} t={t} code={project.currency} ratio={fillRatio(n, actuals)}
              highlighted={!!highlightId && n.data.itemId === highlightId}
              hovered={hover?.data.id === n.data.id}
              onEnter={() => setHover(n)} onLeave={() => setHover(null)}
              onClick={() => { if (n.data.itemId && onPick) onPick(n.data.itemId); }} />
          ))}
        </AnimatePresence>
      </svg>
      {hover && hover.value !== undefined && (
        <div className="menu absolute pointer-events-none px-3 py-2 text-sm z-20" style={{ left: Math.min(mouse.x + 12, size - 180), top: mouse.y + 14, width: 170 }}>
          <div className="font-medium truncate">{hover.data.name}</div>
          <div className="tnum">{fmtMoney(hover.value, project.currency)}</div>
          {total > 0 && <div className="text-xs text-muted tnum">{Math.round((hover.value / total) * 100)}% of the square</div>}
          {(() => { const r = fillRatio(hover, actuals); if (r === null) return null; const d = hover.data; const spent = d.type === "free" ? actuals!.unplannedExpense : actuals!.items[d.itemId!]?.actual ?? 0; return <div className={cx("text-xs tnum", r > 1 ? "text-neg" : "text-muted")}>{d.type === "free" ? "Unplanned spend" : "Spent"} {fmtMoney(spent, project.currency, { compact: true })} · {Math.round(r * 100)}%</div>; })()}
        </div>
      )}
    </div>
  );
}

function Block({ node, t, code, ratio, highlighted, hovered, onEnter, onLeave, onClick }: {
  node: LaidNode; t: object; code: string; ratio: number | null; highlighted: boolean; hovered: boolean; onEnter: () => void; onLeave: () => void; onClick: () => void;
}) {
  const d = node.data;
  const w = Math.max(0, node.x1 - node.x0), h = Math.max(0, node.y1 - node.y0);
  const cx = node.x0 + w / 2, cy = node.y0 + h / 2;
  const group = !!node.children;
  const free = d.type === "free";
  const fill = free ? "none"
    : group ? `oklch(calc(var(--block-l) + 0.06) calc(var(--block-c) * 0.45) ${d.hue})`
    : d.type === "unsplit" ? `oklch(calc(var(--block-l) + 0.04) calc(var(--block-c) * 0.6) ${d.hue})`
    : `oklch(var(--block-l) var(--block-c) ${d.hue})`;
  const over = ratio !== null && ratio > 1.001;
  const stroke = highlighted || hovered ? "var(--accent)" : over ? "var(--neg)" : free ? "var(--border)" : "none";
  const fillH = ratio === null ? 0 : Math.min(1, ratio) * h;
  const fillColor = free ? "var(--neg)" : `oklch(calc(var(--block-l) - 0.13) calc(var(--block-c) * 1.6) ${d.hue})`;
  const clipId = `clip-${d.id.replace(/[^a-zA-Z0-9_-]/g, "_")}`;
  const headerH = group ? (node.depth === 1 || d.type === "side" ? 22 : 18) : 0;
  const showLabel = group ? h > 44 && w > 56 : w > 44 && h > 20;
  const showAmount = !group && h > 40 && w > 60 && node.value !== undefined;
  const label = showLabel ? fit(d.name, w - 12) : "";
  const amount = showAmount ? fit(fmtMoney(node.value ?? 0, code, { compact: true }), w - 12, 6.4) : "";
  const collapsed = { attrX: cx, attrY: cy, width: 0, height: 0, opacity: 0 };
  return (
    <motion.g initial={false} exit={{ opacity: 0 }} transition={t}>
      <motion.rect
        initial={collapsed}
        animate={{ attrX: node.x0, attrY: node.y0, width: w, height: h, opacity: 1 }}
        exit={collapsed}
        transition={t}
        rx={4} fill={fill} stroke={stroke} strokeWidth={highlighted || hovered ? 2 : 1}
        strokeDasharray={free && !highlighted && !hovered && !over ? "4 4" : undefined}
        style={{ cursor: d.itemId ? "pointer" : "default" }}
        onMouseEnter={onEnter} onMouseLeave={onLeave} onClick={onClick}
        data-testid="block" data-type={d.type} data-item={d.itemId} data-name={d.name}
      />
      {ratio !== null && fillH > 0 && (
        <>
          <clipPath id={clipId}><rect x={node.x0} y={node.y0} width={w} height={h} rx={4} /></clipPath>
          <motion.rect initial={false} animate={{ attrX: node.x0, attrY: node.y1 - fillH, width: w, height: fillH }} transition={t}
            fill={fillColor} opacity={free ? 0.28 : 0.55} clipPath={`url(#${clipId})`} style={{ pointerEvents: "none" }} data-testid="fill" />
        </>
      )}
      {label && (
        <motion.text initial={false} animate={{ attrX: node.x0 + 7, attrY: node.y0 + (group ? headerH - 7 : 15), opacity: 1 }} transition={t}
          className={free ? "block-free-label" : "block-label"} fontSize={group ? 11 : 12} fontWeight={group ? 500 : 600} style={{ textTransform: group ? "uppercase" : "none", letterSpacing: group ? 0.4 : 0 }}>
          {label}
        </motion.text>
      )}
      {amount && (
        <motion.text initial={false} animate={{ attrX: node.x0 + 7, attrY: node.y0 + 30, opacity: 0.8 }} transition={t}
          className={free ? "block-free-label" : "block-label tnum"} fontSize={11}>
          {amount}
        </motion.text>
      )}
    </motion.g>
  );
}
