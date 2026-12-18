import type { Money } from "./money";
import { type PeriodKey, addPeriods, diffPeriods } from "./period";
import type { Project } from "./project";
import { projectPeriod } from "./projection";

export interface BalancePoint { period: PeriodKey; balance: Money; surplus: Money }

export interface Runway {
  /** The period the opening balance applies to (balance at its start). */
  from: PeriodKey;
  opening: Money;
  /** Balance at the end of each period, from `from` onwards. */
  points: BalancePoint[];
  /** First period whose closing balance goes below zero, if any within the horizon. */
  runsOutAt: PeriodKey | null;
  /** Months from `from` until the money runs out, or null. */
  monthsLeft: number | null;
  lowest: BalancePoint;
  /** Average planned net per month over the first year. */
  averageNet: Money;
}

/** How long a lump sum survives the plan: carry it forward month by month until it goes negative. */
export function runway(project: Project, opening: Money, from: PeriodKey, horizonMonths = 120): Runway {
  const points: BalancePoint[] = [];
  let balance = opening;
  let runsOutAt: PeriodKey | null = null;
  let lowest: BalancePoint = { period: from, balance: opening, surplus: 0 };
  let firstYear = 0;
  for (let i = 0; i < horizonMonths; i++) {
    const period = addPeriods(from, i);
    const surplus = projectPeriod(project, period).surplus;
    balance += surplus;
    if (i < 12) firstYear += surplus;
    const pt = { period, balance, surplus };
    points.push(pt);
    if (balance < lowest.balance) lowest = pt;
    if (balance < 0 && runsOutAt === null) {
      runsOutAt = period;
      // Keep a few months past the crossing so the picture shows the dip, then stop.
      if (i >= 24) break;
    }
    if (runsOutAt !== null && diffPeriods(runsOutAt, period) >= 3 && i >= 24) break;
  }
  return {
    from, opening, points, runsOutAt,
    monthsLeft: runsOutAt === null ? null : diffPeriods(from, runsOutAt),
    lowest,
    averageNet: Math.round(firstYear / 12),
  };
}
