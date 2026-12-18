import { type ISODate, addDays, addMonthsOn, compareISO, diffDays, parseISO } from "./dates";
import { type PeriodKey, periodEnd, periodStart } from "./period";

export type Frequency = "once" | "weekly" | "fortnightly" | "monthly" | "quarterly" | "yearly";

export const FREQUENCIES: { value: Frequency; label: string; perYear: number }[] = [
  { value: "once", label: "Once", perYear: 0 },
  { value: "weekly", label: "Weekly", perYear: 52 },
  { value: "fortnightly", label: "Every two weeks", perYear: 26 },
  { value: "monthly", label: "Monthly", perYear: 12 },
  { value: "quarterly", label: "Quarterly", perYear: 4 },
  { value: "yearly", label: "Yearly", perYear: 1 },
];

export interface Schedule {
  frequency: Frequency;
  /** First possible occurrence. */
  start: ISODate;
  /** Last possible occurrence; null = ongoing. */
  end: ISODate | null;
  /** For monthly/quarterly/yearly: the day to land on. Defaults to the start's day. */
  dayOfMonth?: number | "last";
}

const MONTH_STEP: Partial<Record<Frequency, number>> = { monthly: 1, quarterly: 3, yearly: 12 };
const DAY_STEP: Partial<Record<Frequency, number>> = { weekly: 7, fortnightly: 14 };

/** Every occurrence of the schedule within [from, to], inclusive, ascending. */
export function occurrences(s: Schedule, from: ISODate, to: ISODate): ISODate[] {
  const lo = compareISO(s.start, from) > 0 ? s.start : from;
  const hi = s.end && compareISO(s.end, to) < 0 ? s.end : to;
  if (compareISO(lo, hi) > 0) return [];
  const out: ISODate[] = [];

  if (s.frequency === "once") {
    if (compareISO(s.start, lo) >= 0 && compareISO(s.start, hi) <= 0) out.push(s.start);
    return out;
  }

  const dayStep = DAY_STEP[s.frequency];
  if (dayStep) {
    const skip = Math.max(0, Math.ceil(diffDays(s.start, lo) / dayStep));
    for (let d = addDays(s.start, skip * dayStep); compareISO(d, hi) <= 0; d = addDays(d, dayStep)) {
      if (compareISO(d, lo) >= 0) out.push(d);
    }
    return out;
  }

  const monthStep = MONTH_STEP[s.frequency] ?? 1;
  const day = s.dayOfMonth ?? parseISO(s.start).d;
  // Start from the month before `lo` to be safe, but never before the schedule start month.
  const loMonth = lo.slice(0, 7) + "-01";
  const startMonth = s.start.slice(0, 7) + "-01";
  const monthsBetween = monthsDiff(startMonth, loMonth);
  let k = Math.max(0, Math.floor(monthsBetween / monthStep) - 1) * monthStep;
  for (;;) {
    const d = addMonthsOn(startMonth, k, day);
    if (compareISO(d, hi) > 0) break;
    if (compareISO(d, s.start) >= 0 && compareISO(d, lo) >= 0) out.push(d);
    k += monthStep;
  }
  return out;
}

function monthsDiff(a: ISODate, b: ISODate): number {
  const pa = parseISO(a), pb = parseISO(b);
  return (pb.y - pa.y) * 12 + (pb.m - pa.m);
}

export function occurrencesInPeriod(s: Schedule, key: PeriodKey): number {
  return occurrences(s, periodStart(key), periodEnd(key)).length;
}

/** Rough monthly equivalent of one amount at a frequency (for sorting and summaries). */
export function monthlyEquivalent(amount: number, frequency: Frequency): number {
  const f = FREQUENCIES.find((x) => x.value === frequency);
  if (!f || f.perYear === 0) return 0;
  return Math.round((amount * f.perYear) / 12);
}

export function frequencyLabel(f: Frequency): string {
  return FREQUENCIES.find((x) => x.value === f)?.label ?? f;
}
