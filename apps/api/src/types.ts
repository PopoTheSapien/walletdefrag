import type { Context } from "hono";
import type { Config } from "./config.ts";
import type { Db } from "./db/client.ts";
import type { Mailer } from "./auth/mailer.ts";

export interface Deps {
  db: Db;
  mailer: Mailer;
  config: Config;
  /** The caller's address, for the per-address limits. */
  ipOf: (c: Context) => string;
}

export type AppEnv = { Variables: { userId: string; ip: string } };
