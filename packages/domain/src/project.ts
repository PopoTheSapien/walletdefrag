import type { Account } from "./account";
import type { Category } from "./category";
import { type ISODate, todayISO } from "./dates";
import { seedCategories } from "./defaults";
import { newId } from "./id";
import type { Item, Split } from "./item";
import type { Money } from "./money";

/** One complete budget. Several projects can exist and be compared. */
export interface Project {
  id: string;
  name: string;
  /** ISO 4217 code; uniform across the whole project. */
  currency: string;
  createdAt: ISODate;
  updatedAt: ISODate;
  categories: Category[];
  items: Item[];
  accounts: Account[];
  /** The lump sum the plan starts from, as at the current month. Optional; 0 when unset. */
  startingBalance?: Money;
}

export function createProject(name: string, currencyCode: string, now: ISODate = todayISO()): Project {
  return {
    id: newId(),
    name,
    currency: currencyCode,
    createdAt: now,
    updatedAt: now,
    categories: seedCategories(),
    items: [],
    accounts: [],
  };
}

function cloneSplits(splits: Split[] | undefined): Split[] | undefined {
  if (!splits) return undefined;
  return splits.map((s) => {
    const out: Split = { id: newId(), name: s.name, amount: s.amount };
    const kids = cloneSplits(s.splits);
    if (kids) out.splits = kids;
    return out;
  });
}

/** A what-if starts from an existing plan. Categories keep their ids so compare lines up. */
export function duplicateProject(p: Project, newName: string, now: ISODate = todayISO()): Project {
  return {
    ...p,
    id: newId(),
    name: newName,
    createdAt: now,
    updatedAt: now,
    categories: p.categories.map((c) => ({ ...c })),
    items: p.items.map((it) => ({
      ...it,
      id: newId(),
      schedule: { ...it.schedule },
      splits: cloneSplits(it.splits) ?? [],
    })),
    accounts: p.accounts.map((a) => ({ ...a })),
  };
}

export function touch(p: Project, now: ISODate = todayISO()): Project {
  return { ...p, updatedAt: now };
}
