import { useMemo, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { type PeriodKey, type PeriodProjection, type PlanVsActual, type Project, periodLabel } from "@walletdefrag/domain";
import { LOCALE, fmtMoney } from "../lib/format";
import { Segmented, cx } from "./ui";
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

/** Room the panel adds around the square: the month pill above, the figures below, 12px of panel each side. */
export const SQUARE_PAD = { x: 24, top: 40, bottom: 34 } as const;

export function BudgetSquare({ project, proj, view, size, period, highlightId, onPick, actuals, onViewChange }: {
  project: Project; proj: PeriodProjection; view: View; size: number; period?: PeriodKey; highlightId?: string | null; onPick?: (itemId: string) => void; actuals?: PlanVsActual | null;
  /** When given, the Spending / Income / Both switch sits on the panel's header row, right of the month. */
  onViewChange?: (v: View) => void;
}) {
  const reduce = useReducedMotion();
  const nodes = useMemo(() => (size > 0 ? layoutTree(buildTree(project, proj, view), size) : []), [project, proj, view, size]);
  const total = view === "expense" ? Math.max(proj.expense, proj.income) : view === "income" ? proj.income : proj.income + Math.max(proj.expense, proj.income);
  const [hover, setHover] = useState<LaidNode | null>(null);
  const [mouse, setMouse] = useState({ x: 0, y: 0 });
  const short = view === "expense" && proj.surplus < 0;
  const t = reduce ? { duration: 0 } : { duration: 0.2, ease: EASE };
  if (size <= 0) return null;

  const comesIn = (n: LaidNode) => view === "income" || (view === "both" && n.ancestors().some((a) => a.data.id === "side:in"));
  const code = project.currency;
  return (
    <div className="relative rounded-[12px] flex flex-col items-center" style={{ width: size + SQUARE_PAD.x, padding: "0 12px 12px", background: "color-mix(in oklab, var(--accent) 7%, transparent)" }}
      onMouseMove={(e) => { const r = e.currentTarget.getBoundingClientRect(); setMouse({ x: e.clientX - r.left, y: e.clientY - r.top }); }}>
      <div className="h-[40px] w-full relative flex items-center justify-center">
        {period && <span className="inline-flex items-center h-5 px-2.5 rounded-[10px] text-[11px] font-semibold bg-accent text-accent-ink" data-testid="square-period">{periodLabel(period, LOCALE)}</span>}
        {onViewChange && (
          <div className="absolute right-0 top-1/2 -translate-y-1/2" data-testid="square-view-switch">
            <Segmented size="sm" value={view} onChange={onViewChange} options={[{ value: "expense", label: "Spending" }, { value: "income", label: "Income" }, { value: "both", label: "Both" }]} />
          </div>
        )}
      </div>
      <svg width={size} height={size} className="block overflow-visible" data-testid="budget-square" data-view={view}>
        {short && <rect x={0.5} y={0.5} width={size - 1} height={size - 1} rx={8} fill="none" stroke="var(--neg)" strokeWidth={1.5} strokeDasharray="4 3" />}
        <AnimatePresence initial={false}>
          {nodes.map((n) => (
            <Block key={n.data.id} node={n} t={t} code={code} ratio={fillRatio(n, actuals)}
              highlighted={!!highlightId && n.data.itemId === highlightId}
              hovered={hover?.data.id === n.data.id}
              onEnter={() => setHover(n)} onLeave={() => setHover(null)}
              onClick={() => { if (n.data.itemId && onPick) onPick(n.data.itemId); }} />
          ))}
        </AnimatePresence>
      </svg>
      <div className="h-[22px] flex items-end text-[10.5px] text-muted tnum whitespace-nowrap">
        {fmtMoney(proj.income, code, { compact: true })} in · {fmtMoney(proj.expense, code, { compact: true })} out · <span className={cx("ml-1", proj.surplus < 0 ? "text-neg" : "text-pos")}>{proj.surplus < 0 ? "short" : "free"} {fmtMoney(Math.abs(proj.surplus), code, { compact: true })}</span>
      </div>
      {hover && hover.value !== undefined && (() => {
        const d = hover.data;
        const flip = mouse.x + 230 > size + SQUARE_PAD.x;
        const r = fillRatio(hover, actuals);
        const spent = r === null ? null : d.type === "free" ? actuals!.unplannedExpense : actuals!.items[d.itemId!]?.actual ?? 0;
        return (
          <div className="card absolute z-10 pointer-events-none px-2.5 py-1.5 text-xs whitespace-nowrap shadow-[var(--shadow)]" data-testid="square-readout"
            style={{ left: flip ? mouse.x - 14 : mouse.x + 14, top: mouse.y + 14, transform: flip ? "translateX(-100%)" : undefined }}>
            <div className="flex items-center gap-1.5 font-medium text-ink">
              {d.type !== "free" && <i className="inline-block w-2 h-2 rounded-[2px]" style={{ background: `oklch(var(--flow-l) var(--flow-c) ${d.hue})` }} />}
              {d.name}
            </div>
            <div className="tnum text-muted mt-0.5">
              <span className="font-semibold text-ink">{fmtMoney(hover.value, code, { compact: true })}</span>
              {total > 0 && <span> · {Math.round((hover.value / total) * 100)}%</span>}
              {spent !== null && r !== null && <span className={r > 1 ? "text-neg" : ""}> · {d.type === "free" ? "unplanned" : "so far"} {fmtMoney(spent, code, { compact: true })}</span>}
            </div>
          </div>
        );
      })()}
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
  // The flow's tones: a leaf is a full stream colour, a category a wash of it; a side draws nothing itself.
  const tone = `oklch(var(--flow-l) var(--flow-c) ${d.hue})`;
  const fill = free ? "none" : d.type === "side" ? "var(--flow-bar)" : group ? tone : d.type === "unsplit" ? tone : tone;
  const fillOpacity = free ? 0 : d.type === "side" ? 0 : group ? 0.22 : d.type === "unsplit" ? 0.45 : 0.85;
  const over = ratio !== null && ratio > 1.001;
  const stroke = highlighted || hovered ? "var(--accent)" : over ? "var(--neg)" : free ? "var(--border)" : "none";
  const fillH = ratio === null ? 0 : Math.min(1, ratio) * h;
  const fillColor = free ? "var(--neg)" : `oklch(calc(var(--flow-l) - 0.18) var(--flow-c) ${d.hue})`;
  const clipId = `clip-${d.id.replace(/[^a-zA-Z0-9_-]/g, "_")}`;
  const side = d.type === "side";
  const headerH = group && !side ? (node.depth === 1 ? 22 : 18) : 0;
  const showLabel = side ? false : group ? h > 44 && w > 56 : w > 44 && h > 20;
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
        rx={6} fill={fill} fillOpacity={fillOpacity} stroke={stroke} strokeWidth={highlighted || hovered ? 2 : 1}
        strokeDasharray={free && !highlighted && !hovered && !over ? "4 4" : undefined}
        style={{ cursor: d.itemId ? "pointer" : "default" }}
        onMouseEnter={onEnter} onMouseLeave={onLeave} onClick={onClick}
        data-testid="block" data-type={d.type} data-item={d.itemId} data-name={d.name}
      />
      {ratio !== null && fillH > 0 && (
        <>
          <clipPath id={clipId}><rect x={node.x0} y={node.y0} width={w} height={h} rx={6} /></clipPath>
          <motion.rect initial={false} animate={{ attrX: node.x0, attrY: node.y1 - fillH, width: w, height: fillH }} transition={t}
            fill={fillColor} opacity={free ? 0.28 : 0.55} clipPath={`url(#${clipId})`} style={{ pointerEvents: "none" }} data-testid="fill" />
        </>
      )}
      {label && (
        <motion.text initial={false} animate={{ attrX: node.x0 + 7, attrY: node.y0 + (group ? headerH - 7 : 15), opacity: 1 }} transition={t}
          className={free || group ? "block-free-label" : "block-label"} fontSize={group ? 11 : 12} fontWeight={500}>
          {label}
        </motion.text>
      )}
      {amount && (
        <motion.text initial={false} animate={{ attrX: node.x0 + 7, attrY: node.y0 + 30, opacity: 1 }} transition={t}
          className="block-free-label tnum" fontSize={11}>
          {amount}
        </motion.text>
      )}
    </motion.g>
  );
}
