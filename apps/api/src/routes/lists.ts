import { and, eq, sql, type SQL } from "drizzle-orm";
import { Hono } from "hono";
import { z } from "zod";
import { projects, transactions } from "../db/schema.ts";
import type { AppEnv, Deps } from "../types.ts";

/** Lists are ordered and paged here, on the server, so paging holds whichever column is sorted. Every column
 *  can be sorted both ways, including the ones looked up from the project (category and account names). */
const Page = z.object({
  dir: z.enum(["asc", "desc"]).default("asc"),
  limit: z.coerce.number().int().min(1).max(200).default(50),
  offset: z.coerce.number().int().min(0).default(0),
});

const TXN_SORTS = ["date", "payee", "amount", "category", "account", "status"] as const;
const PROJECT_SORTS = ["name", "currency", "items", "created", "updated"] as const;

const t = transactions, p = projects;
const nameIn = (list: "categories" | "accounts", idField: string): SQL =>
  sql`(select lower(e->>'name') from ${p} pp, jsonb_array_elements(pp.data->${list}) e where pp.id = ${t.projectId} and e->>'id' = ${t.data}->>${idField})`;

const TXN_ORDER: Record<(typeof TXN_SORTS)[number], SQL> = {
  date: sql`${t.data}->>'date'`,
  payee: sql`lower(${t.data}->>'payee')`,
  amount: sql`(${t.data}->>'amount')::bigint`,
  category: nameIn("categories", "categoryId"),
  account: nameIn("accounts", "accountId"),
  status: sql`${t.data}->>'status'`,
};
const PROJECT_ORDER: Record<(typeof PROJECT_SORTS)[number], SQL> = {
  name: sql`lower(${p.data}->>'name')`,
  currency: sql`${p.data}->>'currency'`,
  items: sql`jsonb_array_length(coalesce(${p.data}->'items', '[]'::jsonb))`,
  created: sql`${p.data}->>'createdAt'`,
  updated: sql`${p.modifiedAt}`,
};

function order(expr: SQL, dir: "asc" | "desc", tie: SQL): SQL {
  // Empty values go last both ways; the id keeps pages stable when values tie.
  return dir === "asc" ? sql`${expr} asc nulls last, ${tie} asc` : sql`${expr} desc nulls last, ${tie} asc`;
}

export function listRoutes({ db }: Deps) {
  const app = new Hono<AppEnv>();

  app.get("/projects", async (c) => {
    const q = Page.extend({ sort: z.enum(PROJECT_SORTS).default("name") }).safeParse(c.req.query());
    if (!q.success) return c.json({ error: "invalid" }, 400);
    const { sort, dir, limit, offset } = q.data;
    const where = and(eq(p.userId, c.get("userId")), eq(p.deleted, false));
    const [rows, [count]] = await Promise.all([
      db.select({ data: p.data }).from(p).where(where).orderBy(order(PROJECT_ORDER[sort], dir, sql`${p.id}`)).limit(limit).offset(offset),
      db.select({ n: sql<number>`count(*)::int` }).from(p).where(where),
    ]);
    return c.json({ rows: rows.map((r) => r.data), total: count?.n ?? 0, sort, dir, limit, offset });
  });

  app.get("/projects/:id/transactions", async (c) => {
    const q = Page.extend({ sort: z.enum(TXN_SORTS).default("date") }).safeParse(c.req.query());
    if (!q.success) return c.json({ error: "invalid" }, 400);
    const { sort, dir, limit, offset } = q.data;
    const where = and(eq(t.userId, c.get("userId")), eq(t.projectId, c.req.param("id")), eq(t.deleted, false));
    const [rows, [count]] = await Promise.all([
      db.select({ data: t.data }).from(t).where(where).orderBy(order(TXN_ORDER[sort], dir, sql`${t.id}`)).limit(limit).offset(offset),
      db.select({ n: sql<number>`count(*)::int` }).from(t).where(where),
    ]);
    return c.json({ rows: rows.map((r) => r.data), total: count?.n ?? 0, sort, dir, limit, offset });
  });

  return app;
}
