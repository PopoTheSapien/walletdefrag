import type { Kind } from "./item";
import type { Money } from "./money";
import type { PeriodKey } from "./period";
import type { Project } from "./project";
import { projectPeriod } from "./projection";

export interface Delta { a: Money; b: Money; delta: Money }

export interface CompareRow extends Delta {
  /** Category name; rows match across projects by name (ids differ unless duplicated). */
  name: string;
  kind: Kind;
}

export interface Comparison {
  period: PeriodKey;
  income: Delta;
  expense: Delta;
  surplus: Delta;
  categories: CompareRow[];
}

function d(a: Money, b: Money): Delta { return { a, b, delta: b - a }; }

export function compareProjects(a: Project, b: Project, period: PeriodKey): Comparison {
  const pa = projectPeriod(a, period), pb = projectPeriod(b, period);
  const nameOf = (p: Project, id: string) => p.categories.find((c) => c.id === id)?.name ?? "Uncategorised";
  const rows = new Map<string, CompareRow>();
  for (const c of pa.byCategory) {
    const key = `${c.kind}:${nameOf(a, c.categoryId).toLowerCase()}`;
    const r = rows.get(key) ?? { name: nameOf(a, c.categoryId), kind: c.kind, a: 0, b: 0, delta: 0 };
    r.a += c.amount; rows.set(key, r);
  }
  for (const c of pb.byCategory) {
    const key = `${c.kind}:${nameOf(b, c.categoryId).toLowerCase()}`;
    const r = rows.get(key) ?? { name: nameOf(b, c.categoryId), kind: c.kind, a: 0, b: 0, delta: 0 };
    r.b += c.amount; rows.set(key, r);
  }
  const categories = [...rows.values()].map((r) => ({ ...r, delta: r.b - r.a }))
    .sort((x, y) => x.kind.localeCompare(y.kind) || Math.abs(y.delta) - Math.abs(x.delta));
  return {
    period,
    income: d(pa.income, pb.income),
    expense: d(pa.expense, pb.expense),
    surplus: d(pa.surplus, pb.surplus),
    categories,
  };
}
