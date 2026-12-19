import { sql } from "drizzle-orm";
import { createApp } from "../src/app.ts";
import { ConsoleMailer } from "../src/auth/mailer.ts";
import { readConfig } from "../src/config.ts";
import { migrateDb, openDb } from "../src/db/client.ts";

export const TEST_DB = process.env.TEST_DATABASE_URL ?? "postgres://localhost/walletdefrag_test";

/** A fresh schema, the app, and a way to call it as if from a given address. */
export async function setup() {
  const { db, close } = openDb(TEST_DB);
  await db.execute(sql`drop schema if exists public cascade; drop schema if exists drizzle cascade; create schema public;`);
  await migrateDb(db);
  const mailer = new ConsoleMailer(true);
  const app = createApp({ db, mailer, config: readConfig({ DATABASE_URL: TEST_DB }), ipOf: (c) => c.req.header("x-test-ip") ?? "10.0.0.1" });
  const call = async (method: string, path: string, body?: unknown, opts: { token?: string; ip?: string } = {}) => {
    const headers: Record<string, string> = { "content-type": "application/json" };
    if (opts.token) headers.authorization = `Bearer ${opts.token}`;
    if (opts.ip) headers["x-test-ip"] = opts.ip;
    const res = await app.request(path, { method, headers, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
    return { status: res.status, body: (await res.json()) as Record<string, any> };
  };
  /** Sign up and spend the mailed code; returns the session token. */
  const signUp = async (email: string, password = "correct horse battery", ip?: string) => {
    const r = await call("POST", "/auth/signup", { email, password }, ip ? { ip } : {});
    const code = mailer.latestTo(email.toLowerCase())!.code!;
    const s = await call("POST", "/auth/code", { challengeId: r.body.challengeId, code }, ip ? { ip } : {});
    return s.body.token as string;
  };
  return { db, close, mailer, call, signUp };
}
