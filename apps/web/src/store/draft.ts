import {
  type Category, type Frequency, type ISODate, type Item, type Kind, type QuickAdd, type Schedule, type Split,
  compareISO, currency, findCategoryByName, isISODate, newId, parseMoneyInput, todayISO,
} from "@walletdefrag/domain";

export interface SplitDraft { id: string; name: string; amountText: string; splits: SplitDraft[] }

export interface ItemDraft {
  id: string | null;
  kind: Kind;
  name: string;
  amountText: string;
  frequency: Frequency;
  /** null = same day as the start date. */
  dayOfMonth: number | "last" | null;
  start: ISODate;
  end: ISODate | null;
  categoryId: string | null;
  categoryName: string;
  /** True while the category is still being guessed from the name. */
  categoryAuto: boolean;
  splits: SplitDraft[];
  note: string;
}

export const DRAFT_ID = "__draft__";
export const DRAFT_CATEGORY_ID = "__draft_category__";

export function firstOfMonth(today: ISODate): ISODate {
  return today.slice(0, 8) + "01";
}

export function emptyDraft(today: ISODate, kind: Kind = "expense"): ItemDraft {
  return {
    id: null, kind, name: "", amountText: "", frequency: "monthly", dayOfMonth: null,
    start: firstOfMonth(today), end: null, categoryId: null, categoryName: "", categoryAuto: true, splits: [], note: "",
  };
}

export function draftFromQuickAdd(q: QuickAdd, categories: Category[], today: ISODate): ItemDraft {
  const cat = findCategoryByName(categories, q.category, q.kind);
  return {
    ...emptyDraft(today, q.kind),
    name: q.name,
    frequency: q.frequency,
    dayOfMonth: q.dayOfMonth ?? null,
    categoryId: cat?.id ?? null,
    categoryName: cat?.name ?? q.category,
    categoryAuto: false,
  };
}

export function minorToText(minor: number, code: string): string {
  const digits = currency(code).minorDigits;
  const major = minor / 10 ** digits;
  return Number.isInteger(major) ? String(major) : major.toFixed(digits);
}

function splitsToDraft(splits: Split[] | undefined, code: string): SplitDraft[] {
  return (splits ?? []).map((s) => ({ id: s.id, name: s.name, amountText: minorToText(s.amount, code), splits: splitsToDraft(s.splits, code) }));
}

export function draftFromItem(item: Item, categories: Category[], code: string): ItemDraft {
  const cat = categories.find((c) => c.id === item.categoryId);
  return {
    id: item.id,
    kind: item.kind,
    name: item.name,
    amountText: minorToText(item.amount, code),
    frequency: item.schedule.frequency,
    dayOfMonth: item.schedule.dayOfMonth ?? null,
    start: item.schedule.start,
    end: item.schedule.end,
    categoryId: cat?.id ?? null,
    categoryName: cat?.name ?? "",
    categoryAuto: false,
    splits: splitsToDraft(item.splits, code),
    note: item.note ?? "",
  };
}

export function newSplitDraft(): SplitDraft {
  return { id: newId(), name: "", amountText: "", splits: [] };
}

export function draftAmount(d: ItemDraft, code: string): number | null {
  return parseMoneyInput(d.amountText, code);
}

function splitsFromDraft(splits: SplitDraft[], code: string): Split[] {
  return splits
    .map((s) => {
      const amount = parseMoneyInput(s.amountText, code) ?? 0;
      const out: Split = { id: s.id, name: s.name.trim() || "Split", amount };
      const kids = splitsFromDraft(s.splits, code);
      if (kids.length) out.splits = kids;
      return out;
    })
    .filter((s) => s.amount > 0 || (s.splits && s.splits.length > 0));
}

function schedule(d: ItemDraft): Schedule {
  const s: Schedule = { frequency: d.frequency, start: d.start, end: d.end };
  if (d.dayOfMonth !== null && ["monthly", "quarterly", "yearly"].includes(d.frequency)) s.dayOfMonth = d.dayOfMonth;
  return s;
}

export type Problems = Partial<Record<"name" | "amount" | "start" | "end" | "category" | "splits", string>>;

/** Strict conversion for saving. */
export function draftToItem(d: ItemDraft, code: string, categoryId: string): { item: Item | null; problems: Problems } {
  const problems: Problems = {};
  const name = d.name.trim();
  if (!name) problems.name = "Give it a name";
  const amount = draftAmount(d, code);
  if (amount === null || amount <= 0) problems.amount = "Enter an amount above zero";
  if (!isISODate(d.start)) problems.start = "Pick a start date";
  if (d.end !== null && (!isISODate(d.end) || compareISO(d.end, d.start) < 0)) problems.end = "End must be on or after the start";
  const splits = splitsFromDraft(d.splits, code);
  if (amount !== null) {
    const bad = checkSplits(amount, splits);
    if (bad) problems.splits = bad;
  }
  if (Object.keys(problems).length > 0 || amount === null) return { item: null, problems };
  const item: Item = {
    id: d.id ?? newId(), kind: d.kind, name, categoryId, amount, schedule: schedule(d), splits,
  };
  if (d.note.trim()) item.note = d.note.trim();
  return { item, problems };
}

function checkSplits(total: number, splits: Split[]): string | null {
  const t = splits.reduce((a, s) => a + s.amount, 0);
  if (t > total) return "Splits add up to more than the total";
  for (const s of splits) {
    if (s.splits) { const bad = checkSplits(s.amount, s.splits); if (bad) return bad; }
  }
  return null;
}

/** Lenient conversion for the live preview: needs only an amount above zero. */
export function previewItem(d: ItemDraft, code: string): Item | null {
  const amount = draftAmount(d, code);
  if (amount === null || amount <= 0) return null;
  const start: ISODate = isISODate(d.start) ? d.start : firstOfMonth(todayISO());
  const end = d.end !== null && isISODate(d.end) && compareISO(d.end, start) >= 0 ? d.end : null;
  const splits = splitsFromDraft(d.splits, code);
  const sched = schedule({ ...d, start, end });
  return {
    id: d.id ?? DRAFT_ID,
    kind: d.kind,
    name: d.name.trim() || "New item",
    categoryId: d.categoryId ?? DRAFT_CATEGORY_ID,
    amount,
    schedule: sched,
    splits: checkSplits(amount, splits) ? [] : splits,
  };
}
