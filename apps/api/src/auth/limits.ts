import { and, eq, gte, sql } from "drizzle-orm";
import type { Db } from "../db/client.ts";
import { attempts, challenges } from "../db/schema.ts";

type Kind = "password" | "code" | "signup";

/** How many misses are allowed in a window before that account or address has to wait. */
export const LIMITS = {
  password: { perAccount: 5, perIp: 20, windowMin: 15 },
  code: { perChallenge: 5, perAccount: 10, perIp: 30, windowMin: 60 },
  signup: { perIp: 5, windowMin: 60 },
  /** Codes sent to one account per hour, so nobody can flood an inbox. */
  codesPerHour: 5,
  codeMinutes: 10,
} as const;

export async function record(db: Db, kind: Kind, email: string | null, ip: string, ok: boolean): Promise<void> {
  await db.insert(attempts).values({ kind, email, ip, ok });
}

/** Seconds until the oldest counted miss leaves the window, or 0 if under the limit. */
async function waitFor(db: Db, kind: Kind, by: "email" | "ip", value: string, limit: number, windowMin: number, countOk = false): Promise<number> {
  const since = new Date(Date.now() - windowMin * 60_000);
  const col = by === "email" ? attempts.email : attempts.ip;
  const rows = await db
    .select({ n: sql<number>`count(*)::int`, oldest: sql<Date | null>`min(${attempts.at})` })
    .from(attempts)
    .where(and(eq(attempts.kind, kind), eq(col, value), gte(attempts.at, since), countOk ? undefined : eq(attempts.ok, false)));
  const { n, oldest } = rows[0] ?? { n: 0, oldest: null };
  if (n < limit || !oldest) return 0;
  return Math.max(1, Math.ceil((new Date(oldest).getTime() + windowMin * 60_000 - Date.now()) / 1000));
}

export async function passwordWait(db: Db, email: string, ip: string): Promise<number> {
  const L = LIMITS.password;
  return Math.max(await waitFor(db, "password", "email", email, L.perAccount, L.windowMin), await waitFor(db, "password", "ip", ip, L.perIp, L.windowMin));
}

export async function codeWait(db: Db, email: string | null, ip: string): Promise<number> {
  const L = LIMITS.code;
  return Math.max(email ? await waitFor(db, "code", "email", email, L.perAccount, L.windowMin) : 0, await waitFor(db, "code", "ip", ip, L.perIp, L.windowMin));
}

export async function signupWait(db: Db, ip: string): Promise<number> {
  return waitFor(db, "signup", "ip", ip, LIMITS.signup.perIp, LIMITS.signup.windowMin, true);
}

export async function codesSentRecently(db: Db, userId: string): Promise<number> {
  const since = new Date(Date.now() - 60 * 60_000);
  const rows = await db.select({ n: sql<number>`count(*)::int` }).from(challenges).where(and(eq(challenges.userId, userId), gte(challenges.createdAt, since)));
  return rows[0]?.n ?? 0;
}
