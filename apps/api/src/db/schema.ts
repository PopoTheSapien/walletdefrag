import { sql } from "drizzle-orm";
import { bigint, bigserial, boolean, index, integer, jsonb, pgSequence, pgTable, text, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core";

/** Every write to a synced row takes the next number, so a device asks for "everything after N". */
export const changeSeq = pgSequence("change_seq", { startWith: 1 });

export const users = pgTable("users", {
  id: uuid("id").primaryKey().defaultRandom(),
  /** Stored lower-cased and trimmed; compared the same way. */
  email: text("email").notNull(),
  passwordHash: text("password_hash").notNull(),
  verifiedAt: timestamp("verified_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [uniqueIndex("users_email_key").on(t.email)]);

/** A signed-in device. Only the SHA-256 of the token is kept. */
export const sessions = pgTable("sessions", {
  tokenHash: text("token_hash").primaryKey(),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  lastSeenAt: timestamp("last_seen_at", { withTimezone: true }).notNull().defaultNow(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
}, (t) => [index("sessions_user_idx").on(t.userId)]);

/** The step between a right password and a session: a code sent by email. A decoy (userId null) is never
 *  satisfiable, so the code page looks the same whether or not the account exists. */
export const challenges = pgTable("challenges", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id").references(() => users.id, { onDelete: "cascade" }),
  codeHash: text("code_hash").notNull(),
  attempts: integer("attempts").notNull().default(0),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  usedAt: timestamp("used_at", { withTimezone: true }),
});

/** Every sign-in step, right or wrong, for the per-account and per-address limits. */
export const attempts = pgTable("attempts", {
  id: bigserial("id", { mode: "number" }).primaryKey(),
  kind: text("kind").$type<"password" | "code" | "signup">().notNull(),
  email: text("email"),
  ip: text("ip").notNull(),
  ok: boolean("ok").notNull(),
  at: timestamp("at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [index("attempts_email_idx").on(t.kind, t.email, t.at), index("attempts_ip_idx").on(t.kind, t.ip, t.at)]);

/** A budget as the web app holds it, whole, in `data`. `modifiedAt` (ms) decides last-write-wins. */
export const projects = pgTable("projects", {
  id: text("id").primaryKey(),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  data: jsonb("data"),
  deleted: boolean("deleted").notNull().default(false),
  modifiedAt: bigint("modified_at", { mode: "number" }).notNull(),
  seq: bigint("seq", { mode: "number" }).notNull().default(sql`nextval('change_seq')`),
}, (t) => [index("projects_user_seq_idx").on(t.userId, t.seq)]);

export const transactions = pgTable("transactions", {
  id: text("id").primaryKey(),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  projectId: text("project_id").notNull(),
  data: jsonb("data"),
  deleted: boolean("deleted").notNull().default(false),
  modifiedAt: bigint("modified_at", { mode: "number" }).notNull(),
  seq: bigint("seq", { mode: "number" }).notNull().default(sql`nextval('change_seq')`),
}, (t) => [index("transactions_user_seq_idx").on(t.userId, t.seq), index("transactions_project_idx").on(t.userId, t.projectId)]);
