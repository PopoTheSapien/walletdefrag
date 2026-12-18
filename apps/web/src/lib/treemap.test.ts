import { createProject, projectPeriod, findCategoryByName, type Item } from "@walletdefrag/domain";
import { buildTree, layoutMini, layoutTree, totalOf } from "./treemap";

function fixture() {
  const p = createProject("T", "ZAR", "2026-12-18");
  const cat = (n: string) => findCategoryByName(p.categories, n)!.id;
  const items: Item[] = [
    { id: "sal", kind: "income", name: "Salary", categoryId: cat("Salary"), amount: 3000000, schedule: { frequency: "monthly", start: "2026-12-25", end: null }, splits: [] },
    { id: "rent", kind: "expense", name: "Rent", categoryId: cat("Housing"), amount: 1200000, schedule: { frequency: "monthly", start: "2027-01-01", end: null }, splits: [] },
    { id: "groc", kind: "expense", name: "Groceries", categoryId: cat("Groceries"), amount: 600000, schedule: { frequency: "monthly", start: "2027-01-01", end: null },
      splits: [{ id: "food", name: "Food", amount: 450000 }, { id: "house", name: "Household", amount: 100000 }] },
    { id: "net", kind: "expense", name: "Netflix", categoryId: cat("Subscriptions"), amount: 19900, schedule: { frequency: "monthly", start: "2027-01-01", end: null }, splits: [] },
  ];
  p.items.push(...items);
  return p;
}

describe("treemap", () => {
  it("expense tree sums to income when there is free space", () => {
    const p = fixture();
    const proj = projectPeriod(p, "2027-02");
    const root = buildTree(p, proj, "expense");
    expect(totalOf(root)).toBe(proj.income);
    const free = root.children!.find((c) => c.type === "free");
    expect(free?.value).toBe(proj.surplus);
  });
  it("splits and the unsplit remainder sit under the item", () => {
    const p = fixture();
    const root = buildTree(p, projectPeriod(p, "2027-02"), "expense");
    const groc = root.children!.find((c) => c.name === "Groceries")!.children![0]!;
    expect(groc.children!.map((c) => [c.name, c.value])).toEqual([["Food", 450000], ["Household", 100000], ["Unsplit", 50000]]);
  });
  it("lays every block inside the square and keeps big blocks near square", () => {
    const p = fixture();
    const nodes = layoutTree(buildTree(p, projectPeriod(p, "2027-02"), "expense"), 500);
    expect(nodes.length).toBeGreaterThan(4);
    for (const n of nodes) {
      expect(n.x0).toBeGreaterThanOrEqual(-0.01); expect(n.y0).toBeGreaterThanOrEqual(-0.01);
      expect(n.x1).toBeLessThanOrEqual(500.01); expect(n.y1).toBeLessThanOrEqual(500.01);
      expect(n.x1 - n.x0).toBeGreaterThanOrEqual(0); expect(n.y1 - n.y0).toBeGreaterThanOrEqual(0);
    }
    const leaves = nodes.filter((n) => !n.children);
    const total = leaves.reduce((t, n) => t + (n.value ?? 0), 0);
    for (const n of leaves) {
      if ((n.value ?? 0) / total < 0.05) continue;
      const w = n.x1 - n.x0, h = n.y1 - n.y0;
      expect(Math.max(w / h, h / w)).toBeLessThan(4);
    }
    const free = nodes.find((n) => n.data.type === "free")!;
    expect(free.x1 - free.x0).toBeGreaterThan(100);
  });
  it("both view stacks income above spending and keeps free space", () => {
    const p = fixture();
    const proj = projectPeriod(p, "2027-02");
    const root = buildTree(p, proj, "both");
    expect(root.children!.map((c) => c.type)).toEqual(["side", "side"]);
    expect(totalOf(root)).toBe(proj.income * 2);
    const nodes = layoutTree(root, 400);
    const sides = nodes.filter((n) => n.data.type === "side");
    expect(sides[0]!.data.id).toBe("side:in");
    expect(sides[0]!.y1).toBeLessThanOrEqual(sides[1]!.y0 + 0.01);
    expect(sides[0]!.x1 - sides[0]!.x0).toBeCloseTo(400, 0);
    expect(nodes.some((n) => n.data.type === "free")).toBe(true);
  });
  it("mini layout gives leaves only and fills the square", () => {
    const p = fixture();
    const leaves = layoutMini(buildTree(p, projectPeriod(p, "2027-02"), "expense"), 48);
    expect(leaves.every((n) => !n.children)).toBe(true);
    const area = leaves.reduce((t, n) => t + (n.x1 - n.x0) * (n.y1 - n.y0), 0);
    expect(area).toBeGreaterThan(48 * 48 * 0.85);
  });
  it("income view shows income sources only", () => {
    const p = fixture();
    const root = buildTree(p, projectPeriod(p, "2027-02"), "income");
    expect(root.children!.map((c) => c.name)).toEqual(["Salary"]);
    expect(totalOf(root)).toBe(3000000);
  });
});
