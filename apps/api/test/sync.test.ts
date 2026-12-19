import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { setup } from "./helpers.ts";

let t: Awaited<ReturnType<typeof setup>>;
let ann = "", bob = "";
beforeAll(async () => { t = await setup(); ann = await t.signUp("ann@example.com"); bob = await t.signUp("bob@example.com", undefined, "10.9.0.1"); });
afterAll(async () => { await t.close(); });

const project = (id: string, name: string, extra: Record<string, unknown> = {}) => ({ id, name, currency: "ZAR", createdAt: "2026-12-01", updatedAt: "2026-12-01", items: [], accounts: [], categories: [], ...extra });

describe("sync", () => {
  it("needs a session", async () => {
    expect((await t.call("GET", "/sync/pull")).status).toBe(401);
  });

  it("pushes, pulls from a cursor, and keeps the newer write", async () => {
    await t.call("POST", "/sync/push", { projects: [{ id: "p1", modifiedAt: 100, deleted: false, data: project("p1", "Home") }] }, { token: ann });
    const first = await t.call("GET", "/sync/pull?since=0", undefined, { token: ann });
    expect(first.body.projects.map((p: any) => p.data.name)).toEqual(["Home"]);

    // An older write from another device loses; a newer one wins and shows up after the cursor.
    await t.call("POST", "/sync/push", { projects: [{ id: "p1", modifiedAt: 50, deleted: false, data: project("p1", "Stale") }] }, { token: ann });
    expect((await t.call("GET", `/sync/pull?since=${first.body.cursor}`, undefined, { token: ann })).body.projects).toEqual([]);
    await t.call("POST", "/sync/push", { projects: [{ id: "p1", modifiedAt: 200, deleted: false, data: project("p1", "Home 2027") }] }, { token: ann });
    const next = await t.call("GET", `/sync/pull?since=${first.body.cursor}`, undefined, { token: ann });
    expect(next.body.projects.map((p: any) => p.data.name)).toEqual(["Home 2027"]);
  });

  it("carries deletions and never lets one account touch another's records", async () => {
    await t.call("POST", "/sync/push", { transactions: [{ id: "t1", projectId: "p1", modifiedAt: 10, deleted: false, data: { id: "t1", payee: "Shop" } }] }, { token: ann });
    const hijack = await t.call("POST", "/sync/push", { projects: [{ id: "p1", modifiedAt: 999, deleted: true, data: null }] }, { token: bob });
    expect(hijack.body.rejected).toEqual(["p1"]);
    expect((await t.call("GET", "/sync/pull?since=0", undefined, { token: bob })).body.projects).toEqual([]);

    await t.call("POST", "/sync/push", { transactions: [{ id: "t1", projectId: "p1", modifiedAt: 20, deleted: true, data: null }] }, { token: ann });
    const all = await t.call("GET", "/sync/pull?since=0", undefined, { token: ann });
    expect(all.body.transactions).toMatchObject([{ id: "t1", deleted: true, data: null }]);
    expect(all.body.projects[0].data.name).toBe("Home 2027");
  });
});

describe("server-sorted lists", () => {
  it("sorts transactions by any column both ways, including category names looked up from the project, and pages", async () => {
    const categories = [{ id: "c1", name: "Groceries" }, { id: "c2", name: "Fuel" }, { id: "c3", name: "Rent" }];
    const accounts = [{ id: "a1", name: "Cheque" }, { id: "a2", name: "Card" }];
    await t.call("POST", "/sync/push", { projects: [{ id: "p2", modifiedAt: 1, deleted: false, data: project("p2", "Lists", { categories, accounts }) }] }, { token: ann });
    const txn = (id: string, date: string, amount: number, payee: string, categoryId: string, accountId: string) =>
      ({ id, projectId: "p2", modifiedAt: 1, deleted: false, data: { id, projectId: "p2", date, amount, payee, categoryId, accountId, status: "cleared" } });
    await t.call("POST", "/sync/push", { transactions: [
      txn("x1", "2027-01-03", -50000, "Spar", "c1", "a1"),
      txn("x2", "2027-01-01", -120000, "landlord", "c3", "a1"),
      txn("x3", "2027-01-02", -80000, "Engen", "c2", "a2"),
    ] }, { token: ann });
    const ids = async (q: string) => (await t.call("GET", `/projects/p2/transactions?${q}`, undefined, { token: ann })).body.rows.map((r: any) => r.id);
    expect(await ids("sort=category&dir=asc")).toEqual(["x3", "x1", "x2"]);
    expect(await ids("sort=category&dir=desc")).toEqual(["x2", "x1", "x3"]);
    expect(await ids("sort=account&dir=asc")).toEqual(["x3", "x1", "x2"]);
    expect(await ids("sort=amount&dir=asc")).toEqual(["x2", "x3", "x1"]);
    expect(await ids("sort=payee&dir=asc")).toEqual(["x3", "x2", "x1"]);
    expect(await ids("sort=date&dir=desc&limit=2")).toEqual(["x1", "x3"]);
    expect(await ids("sort=date&dir=desc&limit=2&offset=2")).toEqual(["x2"]);
    expect((await t.call("GET", "/projects/p2/transactions?sort=nonsense", undefined, { token: ann })).status).toBe(400);
    expect((await t.call("GET", "/projects/p2/transactions", undefined, { token: bob })).body.rows).toEqual([]);
  });

  it("sorts projects", async () => {
    const r = await t.call("GET", "/projects?sort=name&dir=desc", undefined, { token: ann });
    expect(r.body.rows.map((p: any) => p.name)).toEqual(["Lists", "Home 2027"]);
    expect(r.body.total).toBe(2);
  });
});
