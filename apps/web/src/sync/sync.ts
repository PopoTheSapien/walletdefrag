import { create } from "zustand";
import type { Project, Transaction } from "@walletdefrag/domain";
import { db, type Pending } from "../store/db";
import { onLocalChange } from "../store/local";
import { useStore } from "../store/useStore";
import { api, API_URL, ApiError } from "./api";

type Status = "off" | "syncing" | "synced" | "offline" | "error";

interface SyncState {
  email: string | null;
  status: Status;
  lastSynced: number | null;
  /** Changes made here that the server hasn't got yet. */
  pending: number;
}

export const useSync = create<SyncState>()(() => ({ email: null, status: "off", lastSynced: null, pending: 0 }));

const KEY = { token: "sync.token", email: "sync.email", cursor: "sync.cursor" } as const;
const get = async <T,>(key: string): Promise<T | null> => ((await db.settings.get(key))?.value as T | undefined) ?? null;
const put = (key: string, value: unknown) => db.settings.put({ key, value });

interface Change { id: string; projectId?: string; modifiedAt: number; deleted: boolean; data: unknown }
interface PullResult { projects: Change[]; transactions: Change[]; cursor: number; more: boolean }

let running: Promise<void> | null = null;
let again = false;

/** Send what changed here, then fetch what changed elsewhere. Safe to call often: overlapping calls fold into one more pass. */
export function syncNow(): Promise<void> {
  if (running) { again = true; return running; }
  running = (async () => {
    try {
      do { again = false; await pass(); } while (again);
    } finally { running = null; }
  })();
  return running;
}

async function pass(): Promise<void> {
  const token = await get<string>(KEY.token);
  if (!token || !API_URL) { useSync.setState({ status: "off" }); return; }
  useSync.setState({ status: "syncing" });
  try {
    await push(token);
    const changed = await pull(token);
    if (changed) await useStore.getState().reload();
    useSync.setState({ status: "synced", lastSynced: Date.now(), pending: await db.outbox.count() });
  } catch (e) {
    if (e instanceof ApiError && e.status === 401) { await forget(); return; }
    useSync.setState({ status: e instanceof ApiError && e.status === 0 ? "offline" : "error", pending: await db.outbox.count() });
  }
}

async function push(token: string): Promise<void> {
  const queue = await db.outbox.toArray();
  for (let i = 0; i < queue.length; i += 400) {
    const batch = queue.slice(i, i + 400);
    const body = { projects: [] as Change[], transactions: [] as Change[] };
    for (const q of batch) {
      const data = q.deleted ? null : q.kind === "project" ? await db.projects.get(q.id) : await db.transactions.get(q.id);
      // Gone locally without a deletion stamp (cleared by a later pull): nothing to send.
      if (!q.deleted && !data) continue;
      const c: Change = { id: q.id, modifiedAt: q.modifiedAt, deleted: q.deleted, data: data ?? null };
      if (q.kind === "project") body.projects.push(c); else body.transactions.push({ ...c, projectId: q.projectId ?? (data as Transaction).projectId });
    }
    await api("/sync/push", { body, token });
    // Clear only the entries that weren't changed again while this batch was in flight.
    await db.transaction("rw", db.outbox, async () => {
      for (const q of batch) { const now = await db.outbox.get(q.key); if (now && now.modifiedAt === q.modifiedAt) await db.outbox.delete(q.key); }
    });
  }
}

/** Applies remote changes, skipping any record with a newer local change still waiting to go. True if anything changed. */
async function pull(token: string): Promise<boolean> {
  let cursor = (await get<number>(KEY.cursor)) ?? 0;
  let changed = false;
  for (;;) {
    const r = await api<PullResult>(`/sync/pull?since=${cursor}`, { token });
    await db.transaction("rw", db.projects, db.transactions, db.outbox, db.settings, async () => {
      const newer = async (kind: Pending["kind"], c: Change) => ((await db.outbox.get(`${kind}:${c.id}`))?.modifiedAt ?? -1) > c.modifiedAt;
      for (const c of r.projects) {
        if (await newer("project", c)) continue;
        if (c.deleted) { await db.projects.delete(c.id); await db.transactions.where("projectId").equals(c.id).delete(); }
        else await db.projects.put(c.data as Project);
        changed = true;
      }
      for (const c of r.transactions) {
        if (await newer("transaction", c)) continue;
        if (c.deleted) await db.transactions.delete(c.id); else await db.transactions.put(c.data as Transaction);
        changed = true;
      }
      await put(KEY.cursor, r.cursor);
    });
    cursor = r.cursor;
    if (!r.more) return changed;
  }
}

/** An untouched starter budget: nothing worth uploading from a fresh browser. */
async function isPristine(p: Project): Promise<boolean> {
  return p.items.length === 0 && p.accounts.length === 0 && !p.startingBalance && (await db.transactions.where("projectId").equals(p.id).count()) === 0;
}

/** After the code is accepted: this browser's budgets join the account (except an untouched starter), then sync. */
export async function signedIn(token: string, email: string): Promise<void> {
  const projects = await db.projects.toArray();
  const keep: Project[] = [], starters: Project[] = [];
  for (const p of projects) (await isPristine(p) ? starters : keep).push(p);
  const at = Date.now();
  await db.transaction("rw", db.outbox, db.transactions, db.settings, async () => {
    for (const p of keep) {
      await db.outbox.put({ key: `project:${p.id}`, kind: "project", id: p.id, modifiedAt: at, deleted: false });
      const txns = await db.transactions.where("projectId").equals(p.id).toArray();
      await db.outbox.bulkPut(txns.map((t) => ({ key: `transaction:${t.id}`, kind: "transaction" as const, id: t.id, projectId: t.projectId, modifiedAt: at, deleted: false })));
    }
    await put(KEY.token, token);
    await put(KEY.email, email);
    await put(KEY.cursor, 0);
  });
  useSync.setState({ email });
  await syncNow();
  // The account already had budgets: the empty starter made on this browser is just in the way.
  if (starters.length && (await db.projects.count()) > starters.length) {
    await db.projects.bulkDelete(starters.map((p) => p.id));
    await useStore.getState().reload();
  }
}

/** Sign out: send anything waiting, end the session, and clear this browser's copy (it stays in the account). */
export async function signOut(): Promise<void> {
  const token = await get<string>(KEY.token);
  if (token) {
    await syncNow().catch(() => {});
    await api("/auth/signout", { token }).catch(() => {});
  }
  await forget();
  await db.transaction("rw", db.projects, db.transactions, db.outbox, async () => {
    await db.projects.clear(); await db.transactions.clear(); await db.outbox.clear();
  });
  await useStore.getState().reload();
}

async function forget(): Promise<void> {
  await db.settings.bulkDelete([KEY.token, KEY.email, KEY.cursor]);
  useSync.setState({ email: null, status: "off", lastSynced: null, pending: await db.outbox.count() });
}

let started = false;
/** Start syncing on load if signed in: shortly after each change, when the tab comes back, when back online, and every minute. */
export async function startSync(): Promise<void> {
  if (started || !API_URL) return;
  started = true;
  const email = await get<string>(KEY.email);
  useSync.setState({ email, pending: await db.outbox.count() });
  let timer: ReturnType<typeof setTimeout> | null = null;
  onLocalChange(() => {
    void db.outbox.count().then((pending) => useSync.setState({ pending }));
    if (timer) clearTimeout(timer);
    timer = setTimeout(() => void syncNow(), 1500);
  });
  window.addEventListener("focus", () => void syncNow());
  window.addEventListener("online", () => void syncNow());
  setInterval(() => { if (document.visibilityState === "visible") void syncNow(); }, 60_000);
  if (email) await syncNow();
}
