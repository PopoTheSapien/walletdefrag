import { findCategoryByName } from "./category";
import { createProject } from "./project";
import { runway } from "./runway";

function plan(income: number, expense: number) {
  const p = createProject("T", "ZAR", "2026-12-18");
  const cat = (n: string) => findCategoryByName(p.categories, n)!.id;
  if (income) p.items.push({ id: "i", kind: "income", name: "Salary", categoryId: cat("Salary"), amount: income, schedule: { frequency: "monthly", start: "2026-01-25", end: null }, splits: [] });
  p.items.push({ id: "e", kind: "expense", name: "Living", categoryId: cat("Other"), amount: expense, schedule: { frequency: "monthly", start: "2026-01-01", end: null }, splits: [] });
  return p;
}

describe("runway", () => {
  it("finds the month a lump sum runs out", () => {
    const r = runway(plan(0, 500000), 2400000, "2026-12");
    expect(r.points[0]).toEqual({ period: "2026-12", balance: 1900000, surplus: -500000 });
    expect(r.runsOutAt).toBe("2027-04");
    expect(r.monthsLeft).toBe(4);
    expect(r.lowest.balance).toBeLessThan(0);
    expect(r.averageNet).toBe(-500000);
  });
  it("never runs out when the plan is in surplus", () => {
    const r = runway(plan(3000000, 2500000), 0, "2026-12", 36);
    expect(r.runsOutAt).toBeNull();
    expect(r.monthsLeft).toBeNull();
    expect(r.points.length).toBe(36);
    expect(r.points[35]!.balance).toBe(500000 * 36);
  });
  it("a deficit with no money runs out immediately", () => {
    const r = runway(plan(100000, 200000), 0, "2026-12");
    expect(r.runsOutAt).toBe("2026-12");
    expect(r.monthsLeft).toBe(0);
  });
});
