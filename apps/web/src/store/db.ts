import Dexie, { type EntityTable } from "dexie";
import type { Project, Transaction } from "@walletdefrag/domain";

export interface Setting { key: string; value: unknown }

/** A local change that has not reached the server yet. One entry per record; a later change replaces it. */
export interface Pending { key: string; kind: "project" | "transaction"; id: string; projectId?: string; modifiedAt: number; deleted: boolean }

export const db = new Dexie("walletdefrag") as Dexie & {
  projects: EntityTable<Project, "id">;
  settings: EntityTable<Setting, "key">;
  transactions: EntityTable<Transaction, "id">;
  outbox: EntityTable<Pending, "key">;
};

db.version(1).stores({
  projects: "id, name, updatedAt",
  settings: "key",
});

db.version(2).stores({
  projects: "id, name, updatedAt",
  settings: "key",
  transactions: "id, projectId, [projectId+date], accountId",
});

db.version(3).stores({
  projects: "id, name, updatedAt",
  settings: "key",
  transactions: "id, projectId, [projectId+date], accountId",
  outbox: "key, kind",
});
