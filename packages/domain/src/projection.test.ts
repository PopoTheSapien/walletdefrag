import { compareProjects } from "./compare";
import { findCategoryByName } from "./category";
import { splitDepth, unsplitRemainder, validateSplits, type Item } from "./item";
import { createProject, duplicateProject } from "./project";
import { defaultHorizon, projectPeriod, projectRange, runningBalance } from "./projection";

function mk(): { p: ReturnType<typeof createProject>; add: (it: Omit<Item, "id" | "splits"> & { splits?: Item["splits"] }) => Item } {
  const p = createProject("Current", "ZAR", "2026-12-18");
  let n = 0;
  const add = (it: Omit<Item, "id" | "splits"> & { splits?: Item["splits"] }) => {
    const item: Item = { id: `i${++n}`, splits: [], ...it };
    p.items.push(item);
    return item;
  };
  return { p, add };
}
const cat = (p: ReturnType<typeof createProject>, name: string) => findCategoryByName(p.categories, name)!.id;

describe("projection", () => {
  it("seeds the usual categories", () => {
    const { p } = mk();
    expect(p.categories.length).toBe(15);
    expect(findCategoryByName(p.categories, "groceries")?.kind).toBe("expense");
  });
  it("sums income, expense and surplus per period, with occurrences", () => {
    const { p, add } = mk();
    add({ kind: "income", name: "Salary", categoryId: cat(p, "Salary"), amount: 3000000, schedule: { frequency: "monthly", start: "2026-12-25", end: null } });
    add({ kind: "expense", name: "Rent", categoryId: cat(p, "Housing"), amount: 1200000, schedule: { frequency: "monthly", start: "2027-01-01", end: null } });
    add({ kind: "expense", name: "Groceries", categoryId: cat(p, "Groceries"), amount: 150000, schedule: { frequency: "weekly", start: "2027-01-02", end: null } });
    const jan = projectPeriod(p, "2027-01");
    expect(jan.income).toBe(3000000);
    expect(jan.expense).toBe(1200000 + 150000 * 5); // 2,9,16,23,30 Jan
    expect(jan.surplus).toBe(3000000 - 1950000);
    expect(jan.items.find((i) => i.itemId === "i3")?.occurrences).toBe(5);
    const dec = projectPeriod(p, "2026-12");
    expect(dec.expense).toBe(0);
    expect(dec.income).toBe(3000000);
  });
  it("groups by category", () => {
    const { p, add } = mk();
    add({ kind: "expense", name: "Netflix", categoryId: cat(p, "Subscriptions"), amount: 19900, schedule: { frequency: "monthly", start: "2027-01-01", end: null } });
    add({ kind: "expense", name: "Spotify", categoryId: cat(p, "Subscriptions"), amount: 6900, schedule: { frequency: "monthly", start: "2027-01-01", end: null } });
    const jan = projectPeriod(p, "2027-01");
    expect(jan.byCategory).toEqual([{ categoryId: cat(p, "Subscriptions"), kind: "expense", amount: 26800 }]);
  });
  it("ranges, horizon and running balance", () => {
    const { p, add } = mk();
    add({ kind: "income", name: "Salary", categoryId: cat(p, "Salary"), amount: 100, schedule: { frequency: "monthly", start: "2026-06-01", end: "2029-06-01" } });
    const h = defaultHorizon(p, "2026-12-18");
    expect(h).toEqual({ from: "2026-06", to: "2029-06" });
    // Nothing before this month unless something happens there.
    const { p: p2, add: add2 } = mk();
    add2({ kind: "expense", name: "Rent", categoryId: cat(p2, "Housing"), amount: 100, schedule: { frequency: "monthly", start: "2027-02-01", end: null } });
    expect(defaultHorizon(p2, "2026-12-18")).toEqual({ from: "2026-12", to: "2028-12" });
    expect(defaultHorizon(p2, "2026-12-18", ["2026-09-03"]).from).toBe("2026-09");
    const r = projectRange(p, "2026-06", "2026-08");
    expect(r.map((x) => x.surplus)).toEqual([100, 100, 100]);
    expect(runningBalance(r, 50)).toEqual([150, 250, 350]);
  });
});

describe("splits", () => {
  it("remainder and validation", () => {
    const splits = [{ id: "a", name: "Food", amount: 450000 }, { id: "b", name: "Household", amount: 100000, splits: [{ id: "c", name: "Cleaning", amount: 40000 }] }];
    expect(unsplitRemainder(600000, splits)).toBe(50000);
    expect(validateSplits(600000, splits)).toEqual([]);
    expect(validateSplits(500000, splits)).toEqual([{ splitId: null, message: "Splits add up to more than the total" }]);
    expect(validateSplits(600000, [{ id: "a", name: "x", amount: -1 }])[0]?.message).toMatch(/negative/);
    expect(splitDepth(splits)).toBe(2);
    expect(splitDepth([])).toBe(0);
  });
});

describe("compare", () => {
  it("lines categories up by name and reports deltas", () => {
    const { p, add } = mk();
    add({ kind: "income", name: "Salary", categoryId: cat(p, "Salary"), amount: 3000000, schedule: { frequency: "monthly", start: "2026-12-25", end: null } });
    add({ kind: "expense", name: "Rent", categoryId: cat(p, "Housing"), amount: 1200000, schedule: { frequency: "monthly", start: "2027-01-01", end: null } });
    const q = duplicateProject(p, "Move flat", "2026-12-18");
    expect(q.id).not.toBe(p.id);
    expect(q.items[1]!.id).not.toBe(p.items[1]!.id);
    q.items[1]!.amount = 950000;
    const c = compareProjects(p, q, "2027-02");
    expect(c.income.delta).toBe(0);
    expect(c.expense).toEqual({ a: 1200000, b: 950000, delta: -250000 });
    expect(c.surplus.delta).toBe(250000);
    expect(c.categories.find((r) => r.name === "Housing")).toEqual({ name: "Housing", kind: "expense", a: 1200000, b: 950000, delta: -250000 });
  });
});

test("an item switched off leaves the projection but stays in the project", () => {
  const p = createProject("x", "ZAR");
  const cat = p.categories.find((c) => c.kind === "expense")!;
  p.items.push({ id: "a", kind: "expense", name: "Gym", categoryId: cat.id, amount: 50000, schedule: { frequency: "monthly", start: "2026-01-01", end: null }, splits: [] });
  p.items.push({ id: "b", kind: "expense", name: "Rent", categoryId: cat.id, amount: 900000, schedule: { frequency: "monthly", start: "2026-01-01", end: null }, splits: [], enabled: false });
  const proj = projectPeriod(p, "2026-03");
  expect(proj.expense).toBe(50000);
  expect(proj.items.map((i) => i.itemId)).toEqual(["a"]);
  expect(p.items).toHaveLength(2);
});
