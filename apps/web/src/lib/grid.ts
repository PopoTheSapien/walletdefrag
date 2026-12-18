import type { PeriodProjection, PlanVsActual, Project } from "@walletdefrag/domain";

/** Defrag grid: the month's income is a fixed grid of cells; expenses claim cells in category colour.
 *  spent = allocated and spent · planned = allocated, not spent yet (only once the month has actuals)
 *  over = spent beyond the plan · free = nothing claims it. */
export type CellState = "spent" | "planned" | "over" | "free";
export interface Cell { i: number; row: number; col: number; itemId: string | null; name: string; hue: number; state: CellState; amount: number }
export interface GridRun { itemId: string | null; name: string; hue: number; amount: number; spent: number; first: number; count: number }
export interface GridLayout { cols: number; rows: number; unit: number; cells: Cell[]; overflow: Cell[]; runs: GridRun[]; hasActuals: boolean }

export function layoutGrid(project: Project, proj: PeriodProjection, pva: PlanVsActual | null, cols = 10, rows = 10): GridLayout {
  const N = cols * rows;
  const unit = proj.income > 0 ? proj.income / N : proj.expense > 0 ? proj.expense / N : 0;
  const hasActuals = !!pva && pva.actual.count > 0;
  const catOf = (id: string) => project.categories.find((c) => c.id === id);
  const itemOf = (id: string) => project.items.find((i) => i.id === id);

  // Items grouped by category (largest category first, largest item first) so a category is one run of cells.
  const catTotal = new Map<string, number>();
  for (const ia of proj.items) if (ia.kind === "expense" && ia.amount > 0) catTotal.set(ia.categoryId, (catTotal.get(ia.categoryId) ?? 0) + ia.amount);
  const expenses = proj.items.filter((ia) => ia.kind === "expense" && ia.amount > 0)
    .sort((a, b) => (catTotal.get(b.categoryId)! - catTotal.get(a.categoryId)!) || a.categoryId.localeCompare(b.categoryId) || b.amount - a.amount);

  const cells: Cell[] = [];
  const overflow: Cell[] = [];
  const runs: GridRun[] = [];
  const push = (c: Omit<Cell, "i" | "row" | "col">) => {
    if (cells.length < N) { const i = cells.length; cells.push({ ...c, i, row: Math.floor(i / cols), col: i % cols }); }
    else { const i = overflow.length; overflow.push({ ...c, i: N + i, row: rows + Math.floor(i / cols), col: i % cols }); }
  };
  const cellsFor = (amount: number) => (unit > 0 && amount > 0 ? Math.max(1, Math.round(amount / unit)) : 0);

  for (const ia of expenses) {
    const item = itemOf(ia.itemId); const cat = catOf(ia.categoryId);
    const name = item?.name ?? "Item", hue = cat?.hue ?? 40;
    const n = cellsFor(ia.amount);
    const actual = pva?.items[ia.itemId]?.actual ?? 0;
    const spentCells = hasActuals ? Math.min(n, cellsFor(actual)) : n;
    runs.push({ itemId: ia.itemId, name, hue, amount: ia.amount, spent: actual, first: cells.length + overflow.length, count: n });
    for (let k = 0; k < n; k++) push({ itemId: ia.itemId, name, hue, amount: ia.amount, state: k < spentCells ? "spent" : "planned" });
  }
  if (hasActuals && pva) {
    // Spending past the plan, per item, and spending with no plan at all, both claim free cells in red.
    for (const ia of expenses) {
      const a = pva.items[ia.itemId]; if (!a) continue;
      const overCells = cellsFor(Math.max(0, a.actual - a.planned));
      const name = `${itemOf(ia.itemId)?.name ?? "Item"} · over plan`;
      for (let k = 0; k < overCells; k++) push({ itemId: ia.itemId, name, hue: 25, amount: a.actual - a.planned, state: "over" });
    }
    const un = cellsFor(pva.unplannedExpense);
    for (let k = 0; k < un; k++) push({ itemId: null, name: "Unplanned spending", hue: 25, amount: pva.unplannedExpense, state: "over" });
  }
  while (cells.length < N) push({ itemId: null, name: "Free", hue: 0, amount: 0, state: "free" });
  return { cols, rows, unit, cells, overflow, runs, hasActuals };
}
