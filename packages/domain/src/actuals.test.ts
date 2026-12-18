import { actualsForPeriod, planVsActual, accountBalance } from "./actuals";
import { learnRules, suggestCategory } from "./categorise";
import { findCategoryByName } from "./category";
import { createProject } from "./project";
import { txnHash, type Transaction } from "./transaction";

function setup() {
  const p = createProject("T", "ZAR", "2026-12-18");
  const cat = (n: string) => findCategoryByName(p.categories, n)!.id;
  p.items.push(
    { id: "sal", kind: "income", name: "Salary", categoryId: cat("Salary"), amount: 3000000, schedule: { frequency: "monthly", start: "2026-12-25", end: null }, splits: [] },
    { id: "rent", kind: "expense", name: "Rent", categoryId: cat("Housing"), amount: 1200000, schedule: { frequency: "monthly", start: "2026-12-01", end: null }, splits: [] },
    { id: "levy", kind: "expense", name: "Levy", categoryId: cat("Housing"), amount: 300000, schedule: { frequency: "monthly", start: "2026-12-01", end: null }, splits: [] },
    { id: "groc", kind: "expense", name: "Groceries", categoryId: cat("Groceries"), amount: 600000, schedule: { frequency: "monthly", start: "2026-12-01", end: null }, splits: [] },
  );
  const t = (id: string, date: string, amount: number, payee: string, categoryId: string | null, itemId?: string): Transaction => ({
    id, projectId: p.id, accountId: "acc", date, amount, payee, categoryId, itemId: itemId ?? null, status: "cleared", hash: txnHash(date, amount, payee),
  });
  const txns = [
    t("1", "2026-12-01", -1200000, "Landlord", cat("Housing"), "rent"),
    t("2", "2026-12-02", -150000, "Body corporate", cat("Housing")),
    t("3", "2026-12-05", -220000, "Checkers", cat("Groceries")),
    t("4", "2026-12-06", -90000, "Uber", cat("Transport")),
    t("5", "2026-12-07", -4500, "Mystery", null),
    t("6", "2026-12-25", 3000000, "Acme payroll", cat("Salary"), "sal"),
    t("7", "2027-01-03", -10000, "Next month", cat("Groceries")),
  ];
  return { p, cat, txns };
}

describe("actuals", () => {
  it("sums a period and tracks uncategorised", () => {
    const { txns } = setup();
    const a = actualsForPeriod(txns, "2026-12");
    expect(a.count).toBe(6);
    expect(a.income).toBe(3000000);
    expect(a.expense).toBe(1200000 + 150000 + 220000 + 90000 + 4500);
    expect(a.uncategorised).toEqual({ income: 0, expense: 4500 });
    expect(a.byItem).toEqual({ rent: 1200000, sal: 3000000 });
  });
  it("lines actuals up against the plan, sharing unlinked spend pro rata", () => {
    const { p, txns } = setup();
    const r = planVsActual(p, txns, "2026-12");
    expect(r.items.rent).toEqual({ itemId: "rent", planned: 1200000, actual: 1200000 + 120000 });
    expect(r.items.levy).toEqual({ itemId: "levy", planned: 300000, actual: 30000 });
    expect(r.items.groc?.actual).toBe(220000);
    expect(r.items.sal?.actual).toBe(3000000);
    expect(r.unplannedExpense).toBe(90000 + 4500);
    const transport = r.categories.find((c) => c.planned === 0 && c.kind === "expense");
    expect(transport?.actual).toBe(90000);
  });
  it("account balance", () => {
    const { txns } = setup();
    expect(accountBalance(txns, "acc", 100000, "2026-12-31")).toBe(100000 + 3000000 - 1200000 - 150000 - 220000 - 90000 - 4500);
  });
});

describe("categorise", () => {
  it("learns payee rules and suggests, falling back to hints", () => {
    const { p, cat, txns } = setup();
    const rules = learnRules(txns);
    expect(rules.find((r) => r.payee === "checkers")?.categoryId).toBe(cat("Groceries"));
    expect(suggestCategory("CHECKERS SANDTON", "expense", rules, p.categories)).toEqual({ categoryId: cat("Groceries"), itemId: null, source: "rule" });
    expect(suggestCategory("Landlord", "expense", rules, p.categories)).toEqual({ categoryId: cat("Housing"), itemId: "rent", source: "rule" });
    expect(suggestCategory("Netflix.com", "expense", rules, p.categories)).toEqual({ categoryId: cat("Subscriptions"), itemId: null, source: "hint" });
    expect(suggestCategory("Acme payroll", "expense", rules, p.categories)?.source).not.toBe("rule");
    expect(suggestCategory("zzz", "expense", rules, p.categories)).toBeNull();
  });
});
