import { useMemo, useState } from "react";
import type { PeriodProjection, PlanVsActual, Project } from "@walletdefrag/domain";
import { fmtMoney } from "../lib/format";
import { layoutGrid, type Cell } from "../lib/grid";

const GAP = 3;

/** The defrag view: a 10 by 10 grid of the month's income. Each expense claims cells in its category colour.
 *  Solid = spent, light = allocated but not spent yet, red = beyond the plan, hollow = free. Cells keep their
 *  place from month to month, so scrubbing time reads as cells changing state, not shapes moving. */
export function BlockGrid({ project, proj, actuals, width, height, highlightId, onPick }: {
  project: Project; proj: PeriodProjection; actuals: PlanVsActual | null; width: number; height: number; highlightId?: string | null; onPick?: (itemId: string) => void;
}) {
  const g = useMemo(() => layoutGrid(project, proj, actuals), [project, proj, actuals]);
  const [hover, setHover] = useState<Cell | null>(null);
  const [mouse, setMouse] = useState({ x: 0, y: 0 });
  const extraRows = Math.ceil(g.overflow.length / g.cols);
  const totalRows = g.rows + (extraRows > 0 ? extraRows + 0.5 : 0);
  const cell = Math.floor(Math.min((width - GAP * (g.cols - 1)) / g.cols, (height - GAP * (totalRows - 1)) / totalRows));
  if (cell <= 2) return null;
  const W = g.cols * cell + GAP * (g.cols - 1);
  const H = totalRows * cell + GAP * (Math.ceil(totalRows) - 1);
  const code = project.currency;
  const candidate = hover?.itemId ?? highlightId ?? null;
  // Only dim the rest when the highlighted item actually has cells here (a brand-new item being typed does not yet).
  const activeId = candidate && g.runs.some((run) => run.itemId === candidate) ? candidate : null;
  const x = (c: Cell) => c.col * (cell + GAP);
  const y = (c: Cell) => c.row * (cell + GAP) + (c.row >= g.rows ? cell * 0.5 : 0);
  const fill = (c: Cell) => c.state === "free" ? "none" : c.state === "over" ? "var(--neg)" : `oklch(var(--block-l) var(--block-c) ${c.hue})`;
  const opacity = (c: Cell) => {
    const dim = activeId && c.itemId !== activeId && c.state !== "free" ? 0.35 : 1;
    return (c.state === "planned" ? 0.45 : c.state === "over" ? 0.75 : 1) * dim;
  };
  const r = Math.max(2, Math.round(cell * 0.18));
  const all = [...g.cells, ...g.overflow];
  const hoverRun = hover ? g.runs.find((run) => run.itemId === hover.itemId && hover.state !== "over") : null;
  // A name on the first row of each run that has room for it.
  const labels = g.runs.filter((run) => run.count >= 3).map((run) => {
    const first = all[run.first]; if (!first) return null;
    const roomCells = Math.min(run.count, g.cols - first.col);
    const w = roomCells * (cell + GAP) - GAP;
    const max = Math.floor((w - 8) / 6.4);
    if (max < 3) return null;
    const text = run.name.length <= max ? run.name : run.name.slice(0, max - 1) + "…";
    return { key: run.itemId ?? run.name, text, x: x(first) + 5, y: y(first) + Math.min(cell - 4, 14) };
  }).filter((l): l is NonNullable<typeof l> => !!l);

  return (
    <div className="relative" style={{ width: W, height: H }} onMouseMove={(e) => { const b = e.currentTarget.getBoundingClientRect(); setMouse({ x: e.clientX - b.left, y: e.clientY - b.top }); }}>
      <svg width={W} height={H} className="block overflow-visible" data-testid="block-grid">
        {all.map((c) => (
          <rect key={c.i} x={x(c)} y={y(c)} width={cell} height={cell} rx={r} data-testid="cell" data-state={c.state} data-item={c.itemId ?? undefined}
            fill={fill(c)} fillOpacity={opacity(c)}
            stroke={c.state === "free" ? "var(--border)" : c.itemId && c.itemId === activeId ? "var(--ink)" : c.state === "planned" ? `oklch(var(--block-l) var(--block-c) ${c.hue})` : "none"}
            strokeWidth={c.itemId && c.itemId === activeId ? 1.5 : 1} strokeDasharray={c.state === "free" ? "3 3" : undefined}
            style={{ transition: "fill 200ms, fill-opacity 200ms, stroke 120ms", cursor: c.itemId ? "pointer" : "default" }}
            onMouseEnter={() => setHover(c)} onMouseLeave={() => setHover(null)} onClick={() => { if (c.itemId && onPick) onPick(c.itemId); }} />
        ))}
        {cell >= 22 && labels.map((l) => (
          <text key={l.key} x={l.x} y={l.y} className="block-label pointer-events-none" fontSize={11} fontWeight={500}>{l.text}</text>
        ))}
        {g.overflow.length > 0 && (
          <text x={0} y={g.rows * (cell + GAP) + cell * 0.25} fontSize={11} className="fill-[color:var(--neg)]" fontWeight={500}>
            Over the month's income by {fmtMoney(Math.max(0, proj.expense - proj.income), code, { compact: true })}
          </text>
        )}
      </svg>
      {hover && hover.state !== "free" && (
        <div className="menu absolute pointer-events-none px-3 py-2 text-sm z-20" style={{ left: Math.min(mouse.x + 12, W - 190), top: mouse.y + 14, width: 180 }}>
          <div className="font-medium truncate">{hover.name}</div>
          <div className="tnum">{fmtMoney(hover.amount, code)}</div>
          {hoverRun && <div className="text-xs text-muted tnum">{hoverRun.count} of {g.cols * g.rows} cells{g.hasActuals ? ` · spent ${fmtMoney(hoverRun.spent, code, { compact: true })}` : ""}</div>}
        </div>
      )}
      {hover && hover.state === "free" && (
        <div className="menu absolute pointer-events-none px-3 py-2 text-sm z-20" style={{ left: Math.min(mouse.x + 12, W - 190), top: mouse.y + 14, width: 180 }}>
          <div className="font-medium">Free</div>
          <div className="tnum">{fmtMoney(Math.max(0, proj.surplus), code)} left this month</div>
        </div>
      )}
    </div>
  );
}
