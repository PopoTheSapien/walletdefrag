import { type ISODate, parseISO, toISO, daysInMonth } from "./dates";

/** A budgeting period is a calendar month, keyed "YYYY-MM". */
export type PeriodKey = string;

export function periodOf(iso: ISODate): PeriodKey {
  return iso.slice(0, 7);
}

export function periodParts(key: PeriodKey): { y: number; m: number } {
  const m = /^(\d{4})-(\d{2})$/.exec(key);
  if (!m) throw new Error(`Bad period key: ${key}`);
  return { y: Number(m[1]), m: Number(m[2]) };
}

export function periodKey(y: number, m: number): PeriodKey {
  return `${String(y).padStart(4, "0")}-${String(m).padStart(2, "0")}`;
}

export function periodStart(key: PeriodKey): ISODate {
  const { y, m } = periodParts(key);
  return toISO(y, m, 1);
}

export function periodEnd(key: PeriodKey): ISODate {
  const { y, m } = periodParts(key);
  return toISO(y, m, daysInMonth(y, m));
}

export function addPeriods(key: PeriodKey, n: number): PeriodKey {
  const { y, m } = periodParts(key);
  const total = y * 12 + (m - 1) + n;
  return periodKey(Math.floor(total / 12), (total % 12) + 1);
}

export function diffPeriods(a: PeriodKey, b: PeriodKey): number {
  const pa = periodParts(a), pb = periodParts(b);
  return (pb.y - pa.y) * 12 + (pb.m - pa.m);
}

export function periodRange(from: PeriodKey, to: PeriodKey): PeriodKey[] {
  const n = diffPeriods(from, to);
  if (n < 0) return [];
  return Array.from({ length: n + 1 }, (_, i) => addPeriods(from, i));
}

export function periodLabel(key: PeriodKey, locale = "en", style: "short" | "long" = "short"): string {
  const { y, m } = periodParts(key);
  return new Intl.DateTimeFormat(locale, { month: style, year: "numeric", timeZone: "UTC" })
    .format(new Date(Date.UTC(y, m - 1, 1)));
}

export function monthLabel(key: PeriodKey, locale = "en"): string {
  const { y, m } = periodParts(key);
  return new Intl.DateTimeFormat(locale, { month: "short", timeZone: "UTC" }).format(new Date(Date.UTC(y, m - 1, 1)));
}

export { parseISO };
