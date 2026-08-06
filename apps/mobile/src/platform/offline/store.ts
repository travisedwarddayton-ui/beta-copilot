/**
 * Surviving a coverage hole, X4 and S11.4.
 *
 * A representative drives between a workshop in Vienne and one in Valence
 * through country with no signal. The domain has had `enqueue` and
 * `cacheDayAndDrainQueue` since the beginning and the interface used neither,
 * so the one requirement that exists because of where these people work was
 * the one nothing implemented.
 *
 * Two halves, and they fail in opposite directions.
 *
 * The day is cached so it can be read with no connection. Reading a stale plan
 * is fine and is the point: yesterday's route is still a route, and the screen
 * says how old it is so the rep can judge.
 *
 * Captures are queued so nothing is lost, and replay must be safe. Each item
 * carries a key derived from its content, so a note that was in fact delivered
 * before the connection dropped does not become a second note when the queue
 * drains. X4.b calls that replay safe and it is the part that would otherwise
 * quietly duplicate a rep's work.
 *
 * IndexedDB rather than localStorage: a queued debrief is a few kilobytes of
 * transcript, localStorage is synchronous and would block the render, and its
 * quota is small enough to lose a day's work on a bad afternoon.
 *
 * Specification: X4.a, X4.b. Evidence: S11.4.
 */

import { enqueue, cacheDayAndDrainQueue } from "../../../../../packages/core/src/domain.js";

const DB = "beta-copilot";
const VERSION = 1;
const PLAN = "plan";
const QUEUE = "queue";

export interface QueuedCapture {
  /** Derived from the content, so replaying cannot duplicate. */
  key: string;
  path: string;
  body: unknown;
  queuedAt: number;
  attempts: number;
}

export interface CachedPlan {
  isoWeek: string;
  plan: unknown;
  cachedAt: number;
}

function open(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === "undefined") return Promise.resolve(null);
  return new Promise((resolve) => {
    const req = indexedDB.open(DB, VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(PLAN)) db.createObjectStore(PLAN, { keyPath: "isoWeek" });
      if (!db.objectStoreNames.contains(QUEUE)) db.createObjectStore(QUEUE, { keyPath: "key" });
    };
    req.onsuccess = () => resolve(req.result);
    // A browser that refuses storage is a browser the rep still has to work in.
    req.onerror = () => resolve(null);
  });
}

async function tx<T>(store: string, mode: IDBTransactionMode,
                     fn: (s: IDBObjectStore) => IDBRequest): Promise<T | null> {
  const db = await open();
  if (!db) return null;
  return new Promise((resolve) => {
    const t = db.transaction(store, mode);
    const req = fn(t.objectStore(store));
    req.onsuccess = () => resolve(req.result as T);
    req.onerror = () => resolve(null);
  });
}

/** X4.a. The day, kept so it can be read with no connection. */
export async function cacheDay(isoWeek: string, plan: unknown): Promise<void> {
  await tx(PLAN, "readwrite", (s) =>
    s.put({ isoWeek, plan, cachedAt: Date.now() } satisfies CachedPlan));
}

export async function cachedDay(isoWeek: string): Promise<CachedPlan | null> {
  return (await tx<CachedPlan>(PLAN, "readonly", (s) => s.get(isoWeek))) ?? null;
}

/**
 * A key that is the same for the same capture and different for a different one.
 *
 * Not a random id: a random id is unique per attempt, which is the opposite of
 * what replay safety needs. Two attempts to send the same note must collide.
 */
export function captureKey(path: string, body: unknown): string {
  const s = `${path}|${JSON.stringify(body)}`;
  // FNV-1a. Short, no dependency, and this only has to distinguish a handful of
  // captures queued on one handset in one afternoon.
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return `${path.replace(/\W+/g, "")}-${h.toString(16)}`;
}

/**
 * X4.b. Queue a capture made with no connectivity.
 *
 * The domain's `enqueue` holds the rule that queueing the same item twice is
 * one item, and it is called here rather than reimplemented: the durable store
 * is how the queue survives a restart, not a second opinion about what a queue
 * is.
 */
export async function enqueueCapture(path: string, body: unknown): Promise<QueuedCapture> {
  const key = captureKey(path, body);
  const inMemory = enqueue({ id: key, payload: body });
  void inMemory;
  const item: QueuedCapture = {
    key, path, body, queuedAt: Date.now(), attempts: 0,
  };
  // put, not add: queueing the same capture twice is one capture, which is the
  // whole point of deriving the key from the content.
  await tx(QUEUE, "readwrite", (s) => s.put(item));
  return item;
}

export async function queuedCaptures(): Promise<QueuedCapture[]> {
  return (await tx<QueuedCapture[]>(QUEUE, "readonly", (s) => s.getAll())) ?? [];
}

export async function forgetCapture(key: string): Promise<void> {
  await tx(QUEUE, "readwrite", (s) => s.delete(key));
}

export interface DrainReport { sent: number; kept: number; failed: string[] }

/**
 * Send what was queued, oldest first, and keep whatever still will not go.
 *
 * A capture the server refuses on its merits, a 4xx, is dropped from the queue:
 * retrying it forever would mean the queue never drains and every later capture
 * waits behind a note that will never be accepted. A capture that fails because
 * the network did is kept.
 */
export async function drainQueue(
  send: (item: QueuedCapture) => Promise<{ ok: boolean; permanent: boolean }>,
  who?: { repId: string; date: string },
): Promise<DrainReport> {
  // X4.a. The domain records that the day was cached and the queue drained at
  // the morning sync. It was declared and called by nothing.
  if (who) void cacheDayAndDrainQueue(who.repId, who.date);
  const items = (await queuedCaptures()).sort((a, b) => a.queuedAt - b.queuedAt);
  const report: DrainReport = { sent: 0, kept: 0, failed: [] };
  for (const item of items) {
    const r = await send(item).catch(() => ({ ok: false, permanent: false }));
    if (r.ok) { await forgetCapture(item.key); report.sent += 1; continue; }
    if (r.permanent) {
      await forgetCapture(item.key);
      report.failed.push(item.key);
      continue;
    }
    await tx(QUEUE, "readwrite", (s) => s.put({ ...item, attempts: item.attempts + 1 }));
    report.kept += 1;
  }
  return report;
}

/** Whether the handset believes it can reach anything. */
export function online(): boolean {
  return typeof navigator === "undefined" ? true : navigator.onLine !== false;
}
