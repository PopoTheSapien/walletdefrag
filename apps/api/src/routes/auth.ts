import { and, eq, gt, isNull } from "drizzle-orm";
import { Hono } from "hono";
import { z } from "zod";
import { challenges, sessions, users } from "../db/schema.ts";
import { codeHash, DECOY_HASH, hashPassword, newCode, newToken, sameText, sha256, verifyPassword } from "../auth/crypto.ts";
import { codesSentRecently, codeWait, LIMITS, passwordWait, record, signupWait } from "../auth/limits.ts";
import type { AppEnv, Deps } from "../types.ts";

const SESSION_DAYS = 90;
const email = z.string().trim().toLowerCase().email().max(254);
const Credentials = z.object({ email, password: z.string().min(1).max(200) });
const NewCredentials = z.object({ email, password: z.string().min(10, "Use at least 10 characters").max(200) });
const CodeBody = z.object({ challengeId: z.string().uuid(), code: z.string().trim().regex(/^\d{6}$/) });

const tooMany = (retryAfter: number) => ({ error: "locked", retryAfter });

export function authRoutes({ db, mailer, config }: Deps) {
  const app = new Hono<AppEnv>();

  /** A code for this user, or a decoy that no code satisfies. Returns null when the hourly cap is reached. */
  async function issueChallenge(userId: string | null, to: string, purpose: "signin" | "signup"): Promise<string | null> {
    if (userId && (await codesSentRecently(db, userId)) >= LIMITS.codesPerHour) return null;
    const code = newCode();
    const expiresAt = new Date(Date.now() + LIMITS.codeMinutes * 60_000);
    const [row] = await db.insert(challenges).values({ userId, codeHash: "pending", expiresAt }).returning({ id: challenges.id });
    const id = row!.id;
    await db.update(challenges).set({ codeHash: userId ? codeHash(config.secret, id, code) : "decoy" }).where(eq(challenges.id, id));
    if (userId) {
      await mailer.send({
        to,
        subject: `${code} is your Defrag My Budget code`,
        text: `Your code is ${code}. It works for ${LIMITS.codeMinutes} minutes.\n\nIf you didn't try to ${purpose === "signup" ? "create an account" : "sign in"}, you can ignore this email.`,
        code,
      });
    }
    return id;
  }

  app.post("/signup", async (c) => {
    const parsed = NewCredentials.safeParse(await c.req.json().catch(() => null));
    if (!parsed.success) return c.json({ error: "invalid", issues: parsed.error.issues.map((i) => ({ path: i.path.join("."), message: i.message })) }, 400);
    const { email: addr, password } = parsed.data;
    const ip = c.get("ip");
    const wait = await signupWait(db, ip);
    if (wait) return c.json(tooMany(wait), 429);
    await record(db, "signup", addr, ip, true);
    const hash = await hashPassword(password);
    const existing = await db.query.users.findFirst({ where: eq(users.email, addr) });
    if (existing?.verifiedAt) {
      // Same answer as a new account, so the form can't be used to find out who has one. The owner hears about it.
      await mailer.send({ to: addr, subject: "You already have a Defrag My Budget account", text: "Someone tried to create an account with this email. If it was you, sign in instead. If it wasn't, nothing has changed." });
      return c.json({ challengeId: await issueChallenge(null, addr, "signup") });
    }
    let userId: string;
    if (existing) {
      await db.update(users).set({ passwordHash: hash }).where(eq(users.id, existing.id));
      userId = existing.id;
    } else {
      const [u] = await db.insert(users).values({ email: addr, passwordHash: hash }).onConflictDoNothing().returning({ id: users.id });
      if (!u) return c.json({ challengeId: await issueChallenge(null, addr, "signup") });
      userId = u.id;
    }
    const id = await issueChallenge(userId, addr, "signup");
    if (!id) return c.json(tooMany(60 * 60), 429);
    return c.json({ challengeId: id });
  });

  app.post("/signin", async (c) => {
    const parsed = Credentials.safeParse(await c.req.json().catch(() => null));
    if (!parsed.success) return c.json({ error: "invalid" }, 400);
    const { email: addr, password } = parsed.data;
    const ip = c.get("ip");
    const wait = await passwordWait(db, addr, ip);
    if (wait) return c.json(tooMany(wait), 429);
    const user = await db.query.users.findFirst({ where: eq(users.email, addr) });
    const ok = await verifyPassword(password, user?.passwordHash ?? DECOY_HASH);
    await record(db, "password", addr, ip, ok && !!user);
    if (!ok || !user) return c.json({ error: "wrong" }, 401);
    const id = await issueChallenge(user.id, addr, "signin");
    if (!id) return c.json(tooMany(60 * 60), 429);
    return c.json({ challengeId: id });
  });

  app.post("/code", async (c) => {
    const parsed = CodeBody.safeParse(await c.req.json().catch(() => null));
    if (!parsed.success) return c.json({ error: "invalid" }, 400);
    const { challengeId, code } = parsed.data;
    const ip = c.get("ip");
    const ch = await db.query.challenges.findFirst({ where: eq(challenges.id, challengeId) });
    const user = ch?.userId ? await db.query.users.findFirst({ where: eq(users.id, ch.userId) }) : undefined;
    const wait = await codeWait(db, user?.email ?? null, ip);
    if (wait) return c.json(tooMany(wait), 429);
    if (!ch || ch.usedAt || ch.expiresAt < new Date() || ch.attempts >= LIMITS.code.perChallenge) return c.json({ error: "expired" }, 410);
    const right = !!user && sameText(codeHash(config.secret, ch.id, code), ch.codeHash);
    await record(db, "code", user?.email ?? null, ip, right);
    if (!right) {
      const used = ch.attempts + 1;
      await db.update(challenges).set({ attempts: used }).where(eq(challenges.id, ch.id));
      const left = LIMITS.code.perChallenge - used;
      return left > 0 ? c.json({ error: "wrong", left }, 401) : c.json({ error: "expired" }, 410);
    }
    // Only one device can spend a code, even if two send it at once.
    const spent = await db.update(challenges).set({ usedAt: new Date() }).where(and(eq(challenges.id, ch.id), isNull(challenges.usedAt))).returning({ id: challenges.id });
    if (spent.length === 0) return c.json({ error: "expired" }, 410);
    if (!user.verifiedAt) await db.update(users).set({ verifiedAt: new Date() }).where(eq(users.id, user.id));
    const token = newToken();
    await db.insert(sessions).values({ tokenHash: sha256(token), userId: user.id, expiresAt: new Date(Date.now() + SESSION_DAYS * 86_400_000) });
    return c.json({ token, email: user.email });
  });

  return app;
}

/** Bearer token → the signed-in user, or 401. */
export function requireSession({ db }: Deps) {
  return async (c: import("hono").Context<AppEnv>, next: () => Promise<void>) => {
    const header = c.req.header("authorization") ?? "";
    const token = header.startsWith("Bearer ") ? header.slice(7).trim() : "";
    if (!token) return c.json({ error: "signed-out" }, 401);
    const s = await db.query.sessions.findFirst({ where: and(eq(sessions.tokenHash, sha256(token)), gt(sessions.expiresAt, new Date())) });
    if (!s) return c.json({ error: "signed-out" }, 401);
    c.set("userId", s.userId);
    await next();
  };
}

export function sessionRoutes({ db }: Deps) {
  const app = new Hono<AppEnv>();
  app.get("/me", async (c) => {
    const u = await db.query.users.findFirst({ where: eq(users.id, c.get("userId")) });
    return c.json({ email: u?.email ?? null });
  });
  app.post("/signout", async (c) => {
    const token = (c.req.header("authorization") ?? "").slice(7).trim();
    await db.delete(sessions).where(eq(sessions.tokenHash, sha256(token)));
    return c.json({ ok: true });
  });
  return app;
}
