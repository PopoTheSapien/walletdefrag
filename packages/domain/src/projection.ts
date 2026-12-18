import { type ISODate, todayISO } from "./dates";
import type { Kind } from "./item";
import type { Money } from "./money";
import { type PeriodKey, addPeriods, periodOf, periodRange } from "./period";
import type { Project } from "./project";
import { occurrencesInPeriod } from "./schedule";

export interface ItemAmount {
  itemId: string;
  kind: Kind;
  categoryId: string;
  /** Total for the period = per-occurrence amount × occurrences. */
  amount: Money;
  occurrences: number;
}

export interface CategoryAmount {
  categoryId: string;
  kind: Kind;
  amount: Money;
}

export interface PeriodProjection {
  period: PeriodKey;
  income: Money;
  expense: Money;
  /** income − expense; negative = shortfall. */
  surplus: Money;
  items: ItemAmount[];
  byCategory: CategoryAmount[];
}

export function projectPeriod(project: Project, period: PeriodKey): PeriodProjection {
  const items: ItemAmount[] = [];
  const cat = new Map<string, CategoryAmount>();
  let income = 0, expense = 0;
  for (const it of project.items) {
    if (it.enabled === false) continue;
    const n = occurrencesInPeriod(it.schedule, period);
    if (n === 0) continue;
    const amount = it.amount * n;
    items.push({ itemId: it.id, kind: it.kind, categoryId: it.categoryId, amount, occurrences: n });
    if (it.kind === "income") income += amount; else expense += amount;
    const key = `${it.kind}:${it.categoryId}`;
    const c = cat.get(key) ?? { categoryId: it.categoryId, kind: it.kind, amount: 0 };
    c.amount += amount;
    cat.set(key, c);
  }
  return { period, income, expense, surplus: income - expense, items, byCategory: [...cat.values()] };
}

export function projectRange(project: Project, from: PeriodKey, to: PeriodKey): PeriodProjection[] {
  return periodRange(from, to).map((p) => projectPeriod(project, p));
}

export interface Horizon { from: PeriodKey; to: PeriodKey }

/** Three months back and two years forward from today, stretched to cover every item's start. */
/** This month to two years out, stretched to cover every item's start and end and any extra dates given
 *  (transactions, say). Months before this month appear only when something happens in them. */
export function defaultHorizon(project: Project, today: ISODate = todayISO(), include: readonly ISODate[] = []): Horizon {
  const now = periodOf(today);
  let from = now;
  let to = addPeriods(now, 24);
  for (const d of include) { const q = periodOf(d); if (q < from) from = q; if (q > to) to = q; }
  for (const it of project.items) {
    const s = periodOf(it.schedule.start);
    if (s < from) from = s;
    if (it.schedule.end) {
      const e = periodOf(it.schedule.end);
      if (e > to) to = e;
    }
  }
  return { from, to };
}

/** Running balance across the horizon, starting at `opening`. */
export function runningBalance(projections: PeriodProjection[], opening: Money = 0): Money[] {
  const out: Money[] = [];
  let bal = opening;
  for (const p of projections) { bal += p.surplus; out.push(bal); }
  return out;
}
