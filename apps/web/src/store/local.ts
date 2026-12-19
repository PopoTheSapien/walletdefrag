import type { Project, Transaction } from "@walletdefrag/domain";
import { db, type Pending } from "./db";

/** Every change to a budget or a transaction goes through here, so it is saved and queued for sync together. */

type Listener = () => void;
const listeners = new Set<Listener>();
/** Sync listens here to send changes shortly after they are made. */
export function onLocalChange(fn: Listener): () => void { listeners.add(fn); return () => listeners.delete(fn); }
const changed = () => listeners.forEach((fn) => fn());

let last = 0;
/** Milliseconds, strictly increasing within this tab, so two quick edits never share a stamp. */
export function stamp(): number { last = Math.max(Date.now(), last + 1); return last; }

const pendingProject = (id: string, deleted: boolean, at: number): Pending => ({ key: `project:${id}`, kind: "project", id, modifiedAt: at, deleted });
const pendingTxn = (t: { id: string; projectId: string }, deleted: boolean, at: number): Pending => ({ key: `transaction:${t.id}`, kind: "transaction", id: t.id, projectId: t.projectId, modifiedAt: at, deleted });

export async function saveProject(p: Project): Promise<void> {
  const at = stamp();
  await db.transaction("rw", db.projects, db.outbox, async () => {
    await db.projects.put(p);
    await db.outbox.put(pendingProject(p.id, false, at));
  });
  changed();
}

/** The budget and all of its transactions. */
export async function removeProject(id: string): Promise<void> {
  const at = stamp();
  await db.transaction("rw", db.projects, db.transactions, db.outbox, async () => {
    const txns = await db.transactions.where("projectId").equals(id).toArray();
    await db.projects.delete(id);
    await db.transactions.where("projectId").equals(id).delete();
    await db.outbox.bulkPut([pendingProject(id, true, at), ...txns.map((t) => pendingTxn(t, true, at))]);
  });
  changed();
}

export async function saveTxns(txns: Transaction[]): Promise<void> {
  if (txns.length === 0) return;
  const at = stamp();
  await db.transaction("rw", db.transactions, db.outbox, async () => {
    await db.transactions.bulkPut(txns);
    await db.outbox.bulkPut(txns.map((t) => pendingTxn(t, false, at)));
  });
  changed();
}

export async function removeTxn(id: string): Promise<void> {
  const at = stamp();
  await db.transaction("rw", db.transactions, db.outbox, async () => {
    const t = await db.transactions.get(id);
    await db.transactions.delete(id);
    if (t) await db.outbox.put(pendingTxn(t, true, at));
  });
  changed();
}
