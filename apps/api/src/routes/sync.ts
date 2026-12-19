import { and, asc, eq, gt, inArray, sql } from "drizzle-orm";
import { Hono } from "hono";
import { z } from "zod";
import { projects, transactions } from "../db/schema.ts";
import type { AppEnv, Deps } from "../types.ts";

const MAX_BATCH = 500;
const PULL_LIMIT = 1000;

const Change = z.object({
  id: z.string().min(1).max(100),
  modifiedAt: z.number().int().nonnegative(),
  deleted: z.boolean(),
  data: z.record(z.string(), z.unknown()).nullable(),
});
const Push = z.object({
  projects: z.array(Change).max(MAX_BATCH).default([]),
  transactions: z.array(Change.extend({ projectId: z.string().min(1).max(100) })).max(MAX_BATCH * 4).default([]),
});

export interface Row { id: string; projectId?: string; modifiedAt: number; deleted: boolean; data: unknown; seq: number }

/** Push: each record is kept if it is newer than what the server has (last write wins by modifiedAt).
 *  Pull: everything of this user's with a change number after the cursor, oldest first. */
export function syncRoutes({ db }: Deps) {
  const app = new Hono<AppEnv>();

  app.post("/push", async (c) => {
    const parsed = Push.safeParse(await c.req.json().catch(() => null));
    if (!parsed.success) return c.json({ error: "invalid" }, 400);
    const userId = c.get("userId");
    const { projects: ps, transactions: ts } = parsed.data;
    const rejected: string[] = [];
    await db.transaction(async (tx) => {
      for (const table of [projects, transactions] as const) {
        const rows = table === projects ? ps : ts;
        if (rows.length === 0) continue;
        // Ids taken by another account are refused, never overwritten.
        const foreign = await tx.select({ id: table.id }).from(table).where(and(inArray(table.id, rows.map((r) => r.id)), sql`${table.userId} <> ${userId}`));
        const blocked = new Set(foreign.map((f) => f.id));
        for (const r of rows) {
          if (blocked.has(r.id)) { rejected.push(r.id); continue; }
          const values = { id: r.id, userId, data: r.deleted ? null : r.data, deleted: r.deleted, modifiedAt: r.modifiedAt, ...("projectId" in r ? { projectId: (r as { projectId: string }).projectId } : {}) };
          await tx.insert(table).values(values as typeof table.$inferInsert).onConflictDoUpdate({
            target: table.id,
            set: { data: values.data, deleted: values.deleted, modifiedAt: values.modifiedAt, seq: sql`nextval('change_seq')` },
            setWhere: sql`${table.userId} = ${userId} and ${table.modifiedAt} < excluded.modified_at`,
          });
        }
      }
    });
    return c.json({ ok: true, rejected });
  });

  app.get("/pull", async (c) => {
    const userId = c.get("userId");
    const since = Number(c.req.query("since") ?? 0) || 0;
    const pick = <T extends typeof projects | typeof transactions>(t: T) =>
      db.select().from(t as typeof projects).where(and(eq(t.userId, userId), gt(t.seq, since))).orderBy(asc(t.seq)).limit(PULL_LIMIT);
    const [p, t] = await Promise.all([pick(projects), pick(transactions)]);
    // Both lists are cut at the same change number so nothing between the two is skipped.
    const all = [...p.map((r) => ({ ...r, kind: "project" as const })), ...t.map((r) => ({ ...r, kind: "transaction" as const }))].sort((a, b) => a.seq - b.seq).slice(0, PULL_LIMIT);
    const cursor = all.length ? all[all.length - 1]!.seq : since;
    const out = (kind: "project" | "transaction") =>
      all.filter((r) => r.kind === kind).map((r) => ({ id: r.id, ...(kind === "transaction" ? { projectId: (r as unknown as { projectId: string }).projectId } : {}), modifiedAt: r.modifiedAt, deleted: r.deleted, data: r.data, seq: r.seq }));
    return c.json({ projects: out("project"), transactions: out("transaction"), cursor, more: p.length === PULL_LIMIT || t.length === PULL_LIMIT || p.length + t.length > PULL_LIMIT });
  });

  return app;
}
