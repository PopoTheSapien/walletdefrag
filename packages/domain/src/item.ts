import type { Money } from "./money";
import type { Schedule } from "./schedule";

export type Kind = "income" | "expense";

/** A child allocation inside an item. Splits inherit the parent's schedule. */
export interface Split {
  id: string;
  name: string;
  amount: Money;
  splits?: Split[];
}

export interface Item {
  id: string;
  kind: Kind;
  name: string;
  categoryId: string;
  /** Amount per occurrence, in minor units. The source of truth for splits. */
  amount: Money;
  schedule: Schedule;
  splits: Split[];
  note?: string;
  /** False takes the item out of every projection without deleting it (a what-if switch). Missing means on. */
  enabled?: boolean;
}

export const isOn = (it: { enabled?: boolean }): boolean => it.enabled !== false;

export function splitTotal(splits: Split[] | undefined): Money {
  if (!splits) return 0;
  return splits.reduce((t, s) => t + s.amount, 0);
}

/** What is left of the total once the splits are taken out (shown as an "unsplit" sliver). */
export function unsplitRemainder(total: Money, splits: Split[] | undefined): Money {
  return total - splitTotal(splits);
}

export interface SplitProblem { splitId: string | null; message: string }

/** Splits must not exceed their parent, at any level. */
export function validateSplits(total: Money, splits: Split[] | undefined, parentId: string | null = null): SplitProblem[] {
  const problems: SplitProblem[] = [];
  if (!splits || splits.length === 0) return problems;
  const t = splitTotal(splits);
  if (t > total) problems.push({ splitId: parentId, message: "Splits add up to more than the total" });
  for (const s of splits) {
    if (s.amount < 0) problems.push({ splitId: s.id, message: "A split cannot be negative" });
    problems.push(...validateSplits(s.amount, s.splits, s.id));
  }
  return problems;
}

/** Depth of nesting: 0 = no splits, 1 = one level, 2 = two levels. */
export function splitDepth(splits: Split[] | undefined): number {
  if (!splits || splits.length === 0) return 0;
  return 1 + Math.max(0, ...splits.map((s) => splitDepth(s.splits)));
}

export const MAX_SPLIT_DEPTH = 2;
