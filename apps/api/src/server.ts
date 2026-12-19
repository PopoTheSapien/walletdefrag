import { serve } from "@hono/node-server";
import { sql } from "drizzle-orm";
import { getConnInfo } from "@hono/node-server/conninfo";
import { createApp } from "./app.ts";
import { ConsoleMailer } from "./auth/mailer.ts";
import { readConfig } from "./config.ts";
import { migrateDb, openDb } from "./db/client.ts";

const config = readConfig();
const { db, close } = openDb(config.databaseUrl);
// End-to-end runs start from an empty database. Only ever on one whose name ends in _e2e.
if (process.env.RESET_DB === "1" && /_e2e$/.test(new URL(config.databaseUrl).pathname)) {
  await db.execute(sql`drop schema if exists public cascade; drop schema if exists drizzle cascade; create schema public;`);
}
await migrateDb(db);

const app = createApp({
  db,
  mailer: new ConsoleMailer(),
  config,
  ipOf: (c) => (config.trustProxy ? c.req.header("x-forwarded-for")?.split(",")[0]?.trim() : undefined) ?? getConnInfo(c).remote.address ?? "unknown",
});

const server = serve({ fetch: app.fetch, port: config.port }, (info) => console.log(`api on http://localhost:${info.port}`));
const stop = () => server.close(() => void close().then(() => process.exit(0)));
process.on("SIGINT", stop);
process.on("SIGTERM", stop);
