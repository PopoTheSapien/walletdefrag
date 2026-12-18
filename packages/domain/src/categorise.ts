import type { Category } from "./category";
import { findCategoryByName } from "./category";
import { guessCategoryName } from "./defaults";
import type { Kind } from "./item";
import { normalisePayee, type Transaction } from "./transaction";

export interface PayeeRule { payee: string; categoryId: string; itemId: string | null; count: number }

/** What the user did last time with each payee, most frequent category wins. */
export function learnRules(txns: readonly Transaction[]): PayeeRule[] {
  const tally = new Map<string, Map<string, { count: number; itemId: string | null }>>();
  for (const t of txns) {
    if (!t.categoryId) continue;
    const p = normalisePayee(t.payee);
    if (!p) continue;
    const m = tally.get(p) ?? new Map();
    const e = m.get(t.categoryId) ?? { count: 0, itemId: null };
    e.count++;
    if (t.itemId) e.itemId = t.itemId;
    m.set(t.categoryId, e);
    tally.set(p, m);
  }
  const rules: PayeeRule[] = [];
  for (const [payee, m] of tally) {
    let best: PayeeRule | null = null;
    for (const [categoryId, e] of m) if (!best || e.count > best.count) best = { payee, categoryId, itemId: e.itemId, count: e.count };
    if (best) rules.push(best);
  }
  return rules;
}

export interface Suggestion { categoryId: string; itemId: string | null; source: "rule" | "hint" }

/** Rules learnt from the user's own history first, then the built-in name hints. */
export function suggestCategory(payee: string, kind: Kind, rules: readonly PayeeRule[], categories: readonly Category[]): Suggestion | null {
  const p = normalisePayee(payee);
  if (!p) return null;
  const exact = rules.find((r) => r.payee === p);
  const okKind = (id: string) => categories.find((c) => c.id === id)?.kind === kind;
  if (exact && okKind(exact.categoryId)) return { categoryId: exact.categoryId, itemId: exact.itemId, source: "rule" };
  const partial = rules.find((r) => (p.includes(r.payee) || r.payee.includes(p)) && okKind(r.categoryId));
  if (partial) return { categoryId: partial.categoryId, itemId: partial.itemId, source: "rule" };
  const hint = guessCategoryName(payee);
  if (hint) {
    const c = findCategoryByName(categories as Category[], hint, kind);
    if (c) return { categoryId: c.id, itemId: null, source: "hint" };
  }
  return null;
}
