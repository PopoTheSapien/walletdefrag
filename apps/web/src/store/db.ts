import Dexie, { type EntityTable } from "dexie";
import type { Project } from "@walletdefrag/domain";

export interface Setting { key: string; value: unknown }

export const db = new Dexie("walletdefrag") as Dexie & {
  projects: EntityTable<Project, "id">;
  settings: EntityTable<Setting, "key">;
};

db.version(1).stores({
  projects: "id, name, updatedAt",
  settings: "key",
});
