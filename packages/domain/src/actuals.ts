import type { Kind } from "./item";
import type { Money } from "./money";
import { type PeriodKey, periodOf } from "./period";
import type { Project } from "./project";
import { type PeriodProjection, projectPeriod } from "./projection";
import type { Transaction } from "./transaction";

export interface CategoryActual { categoryId: string | null; kind: Kind; amount: Money; count: number }

export interface PeriodActuals {
  period: PeriodKey;
  /** Money in, as a positive number. */
  income: Money;
  /** Money out, as a positive number. */
  expense: Money;
  net: Money;
  byCategory: CategoryActual[];
  /** Transactions linked to a plan item directly. */
  byItem: Record<string, Money>;
  uncategorised: { income: Money; expense: Money };
  count: number;
}

export function actualsForPeriod(txns: readonly Transaction[], period: PeriodKey): PeriodActuals {
  const cats = new Map<string, CategoryActual>();
  const byItem: Record<string, Money> = {};
  let income = 0, expense = 0, count = 0;
  const unc = { income: 0, expense: 0 };
  for (const t of txns) {
    if (periodOf(t.date) !== period) continue;
    count++;
    const kind: Kind = t.amount >= 0 ? "income" : "expense";
    const abs = Math.abs(t.amount);
    if (kind === "income") income += abs; else expense += abs;
    if (t.categoryId === null) { unc[kind] += abs; }
    const key = `${kind}:${t.categoryId ?? ""}`;
    const c = cats.get(key) ?? { categoryId: t.categoryId, kind, amount: 0, count: 0 };
    c.amount += abs; c.count++;
    cats.set(key, c);
    if (t.itemId) byItem[t.itemId] = (byItem[t.itemId] ?? 0) + abs;
  }
  return { period, income, expense, net: income - expense, byCategory: [...cats.values()], byItem, uncategorised: unc, count };
}

export interface ItemActual { itemId: string; planned: Money; actual: Money }
export interface CategoryPlanActual { categoryId: string; kind: Kind; planned: Money; actual: Money }

export interface PlanVsActual {
  period: PeriodKey;
  plan: PeriodProjection;
  actual: PeriodActuals;
  items: Record<string, ItemActual>;
  categories: CategoryPlanActual[];
  /** Spend in categories with nothing planned, plus uncategorised spend: money that came out of "free". */
  unplannedExpense: Money;
  unplannedIncome: Money;
}

/** Lines actuals up against the plan. Transactions linked to an item count for that item;
 *  the rest of a category's spend is shared across its planned items in proportion to their plan. */
export function planVsActual(project: Project, txns: readonly Transaction[], period: PeriodKey): PlanVsActual {
  const plan = projectPeriod(project, period);
  const actual = actualsForPeriod(txns, period);
  const items: Record<string, ItemActual> = {};
  for (const ia of plan.items) items[ia.itemId] = { itemId: ia.itemId, planned: ia.amount, actual: actual.byItem[ia.itemId] ?? 0 };

  const categories: CategoryPlanActual[] = [];
  let unplannedExpense = actual.uncategorised.expense, unplannedIncome = actual.uncategorised.income;
  const plannedKeys = new Set(plan.byCategory.map((c) => `${c.kind}:${c.categoryId}`));

  for (const pc of plan.byCategory) {
    const ac = actual.byCategory.find((a) => a.kind === pc.kind && a.categoryId === pc.categoryId);
    const total = ac?.amount ?? 0;
    categories.push({ categoryId: pc.categoryId, kind: pc.kind, planned: pc.amount, actual: total });
    const members = plan.items.filter((i) => i.kind === pc.kind && i.categoryId === pc.categoryId);
    const linked = members.reduce((t, m) => t + (actual.byItem[m.itemId] ?? 0), 0);
    const unlinked = Math.max(0, total - linked);
    const plannedSum = members.reduce((t, m) => t + m.amount, 0);
    let given = 0;
    members.forEach((m, idx) => {
      const share = idx === members.length - 1 ? unlinked - given : plannedSum > 0 ? Math.round((unlinked * m.amount) / plannedSum) : Math.round(unlinked / members.length);
      given += share;
      items[m.itemId]!.actual += share;
    });
  }
  for (const ac of actual.byCategory) {
    if (ac.categoryId === null) continue;
    if (plannedKeys.has(`${ac.kind}:${ac.categoryId}`)) continue;
    categories.push({ categoryId: ac.categoryId, kind: ac.kind, planned: 0, actual: ac.amount });
    if (ac.kind === "expense") unplannedExpense += ac.amount; else unplannedIncome += ac.amount;
  }
  return { period, plan, actual, items, categories, unplannedExpense, unplannedIncome };
}

/** Balance of an account on a date, from its opening balance and cleared + pending transactions. */
export function accountBalance(txns: readonly Transaction[], accountId: string, opening: Money, upTo?: string): Money {
  let bal = opening;
  for (const t of txns) {
    if (t.accountId !== accountId) continue;
    if (upTo && t.date > upTo) continue;
    bal += t.amount;
  }
  return bal;
}
