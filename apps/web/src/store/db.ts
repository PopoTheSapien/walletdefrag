import Dexie, { type EntityTable } from "dexie";
import type { Project, Transaction } from "@walletdefrag/domain";

export interface Setting { key: string; value: unknown }

export const db = new Dexie("walletdefrag") as Dexie & {
  projects: EntityTable<Project, "id">;
  settings: EntityTable<Setting, "key">;
  transactions: EntityTable<Transaction, "id">;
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
