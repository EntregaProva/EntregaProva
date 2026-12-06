import type { Delivery, DeliveryStatus } from "../api/deliveries.ts";
import type { AppRole, RoleSession } from "../auth/roleSession.ts";

type Store = "pages" | "drafts" | "queue";
type Page = { items: Delivery[]; nextCursor: string | null };

export interface ProofDraft {
  deliveryId: string;
  photo: Blob | null;
  fileName: string | null;
  capturedAt: string | null;
  receiverName: string;
}

interface StoredDraft extends ProofDraft {
  scope: string;
}

export interface QueuedProof {
  deliveryId: string;
  invoiceNumber: string;
  idempotencyKey: string;
  createdAt: number;
  attempts: number;
  nextAttemptAt: number;
  paused: boolean;
  failure?: string;
  warning?: string;
  lease?: { owner: string; until: number };
}

interface StoredProof extends QueuedProof {
  scope: string;
  photo: Blob;
  fileName: string;
  capturedAt: string;
  receiverName: string;
}

interface StoredPage extends Page {
  key: string;
  scope: string;
  updatedAt: number;
}

// Uma tentativa pode incluir o POST e uma consulta de estado, de até 45 s cada.
const LEASE_MS = 120_000;

export const proofScope = ({ uid, tenantId }: RoleSession) => JSON.stringify([uid, tenantId]);
const exitKey = "entregaprova:offline-exit";
const exiting = new Set<string>();

export function setOfflineExit(session: RoleSession, active: boolean) {
  const scope = proofScope(session);
  if (active) exiting.add(scope);
  else exiting.delete(scope);
  if (typeof localStorage === "undefined") return;
  try {
    if (active) localStorage.setItem(exitKey, JSON.stringify({ scope, until: Date.now() + 60_000 }));
    else if (readOfflineExit()?.scope === scope) localStorage.removeItem(exitKey);
  } catch {
    // A instância atual continua protegida se localStorage estiver bloqueado.
  }
}

function readOfflineExit(): { scope: string; until: number } | null {
  try { return typeof localStorage === "undefined" ? null : JSON.parse(localStorage.getItem(exitKey) ?? "null"); }
  catch { return null; }
}

function offlineExitActive(session: RoleSession) {
  const scope = proofScope(session);
  if (exiting.has(scope)) return true;
  const remote = readOfflineExit();
  return remote?.scope === scope && remote.until > Date.now();
}

let connection: Promise<IDBDatabase> | undefined;

function openDb(): Promise<IDBDatabase> {
  connection ??= new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open("entregaprova-offline", 1);
    request.onupgradeneeded = () => {
      const db = request.result;
      db.createObjectStore("pages", { keyPath: "key" }).createIndex("scope", "scope");
      for (const name of ["drafts", "queue"] as const) {
        db.createObjectStore(name, { keyPath: ["scope", "deliveryId"] }).createIndex("scope", "scope");
      }
    };
    request.onerror = () => reject(request.error);
    request.onsuccess = () => {
      const db = request.result;
      db.onversionchange = () => { db.close(); connection = undefined; };
      resolve(db);
    };
  }).catch((error: unknown) => { connection = undefined; throw error; });
  return connection;
}

function result<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function transaction<T>(stores: Store[], mode: IDBTransactionMode, task: (tx: IDBTransaction) => Promise<T>): Promise<T> {
  const db = await openDb();
  const tx = db.transaction(stores, mode);
  const done = new Promise<void>((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onabort = () => reject(tx.error ?? new Error("O armazenamento offline foi interrompido."));
  });
  const work = task(tx).catch((error: unknown) => {
    try { tx.abort(); } catch { /* A transação pode já ter sido encerrada pelo navegador. */ }
    throw error;
  });
  const [value] = await Promise.all([work, done]);
  return value;
}

const pageScope = (session: RoleSession) => JSON.stringify([session.uid, session.tenantId, session.role]);
const roles: AppRole[] = ["admin", "operator", "driver", "financeiro"];
const pageKey = (session: RoleSession, status: DeliveryStatus, cursor: string | null) =>
  JSON.stringify([pageScope(session), status, cursor]);

export async function saveDeliveryPage(session: RoleSession, status: DeliveryStatus, cursor: string | null, page: Page) {
  const items = page.items.map(({ id, invoiceNumber, accessKey, recipient, status, createdAt, rejectionReason }) =>
    ({ id, invoiceNumber, accessKey, recipient, status, createdAt, rejectionReason }));
  const stored: StoredPage = { key: pageKey(session, status, cursor), scope: pageScope(session), updatedAt: Date.now(), items, nextCursor: page.nextCursor };
  await transaction(["pages"], "readwrite", async (tx) => {
    if (!offlineExitActive(session)) await result(tx.objectStore("pages").put(stored));
  });
}

export function countOfflineProofs(session: RoleSession) {
  return transaction(["drafts", "queue"], "readonly", async (tx) => {
    const scope = proofScope(session);
    const [drafts, queued] = await Promise.all(["drafts", "queue"].map(store =>
      result(tx.objectStore(store).index("scope").count(scope))));
    return drafts + queued;
  });
}

export function clearOfflineSession(session: RoleSession) {
  return transaction(["drafts", "queue", "pages"], "readwrite", async tx => {
    const removeScope = async (name: Store, scope: string) => {
      const store = tx.objectStore(name);
      const keys = await result(store.index("scope").getAllKeys(scope));
      await Promise.all(keys.map(key => result(store.delete(key))));
    };
    await Promise.all([
      removeScope("drafts", proofScope(session)),
      removeScope("queue", proofScope(session)),
      ...roles.map(role => removeScope("pages", pageScope({ ...session, role }))),
    ]);
  });
}

export function readDeliveryPage(session: RoleSession, status: DeliveryStatus, cursor: string | null) {
  return transaction(["pages"], "readonly", (tx) =>
    result<StoredPage | undefined>(tx.objectStore("pages").get(pageKey(session, status, cursor))));
}

export async function findCachedDelivery(session: RoleSession, id: string): Promise<Delivery | undefined> {
  const pages = await transaction(["pages"], "readonly", (tx) =>
    result<StoredPage[]>(tx.objectStore("pages").index("scope").getAll(pageScope(session))));
  return pages.sort((a, b) => b.updatedAt - a.updatedAt).flatMap((page) => page.items).find((item) => item.id === id);
}

export function readDraft(session: RoleSession, deliveryId: string) {
  return transaction(["drafts"], "readonly", (tx) =>
    result<StoredDraft | undefined>(tx.objectStore("drafts").get([proofScope(session), deliveryId])));
}

export async function saveDraft(session: RoleSession, draft: ProofDraft) {
  const scope = proofScope(session);
  await transaction(["drafts", "queue"], "readwrite", async (tx) => {
    if (offlineExitActive(session)) return;
    const drafts = tx.objectStore("drafts");
    const key = [scope, draft.deliveryId];
    if (await result(tx.objectStore("queue").getKey(key))) return;
    if (draft.photo || draft.receiverName.trim()) await result(drafts.put({ ...draft, scope }));
    else await result(drafts.delete(key));
  });
}

export function readQueue(session: RoleSession) {
  return transaction(["queue"], "readonly", async (tx) => {
    const entries = await result<StoredProof[]>(tx.objectStore("queue").index("scope").getAll(proofScope(session)));
    return entries.map((entry): QueuedProof => ({
      deliveryId: entry.deliveryId, invoiceNumber: entry.invoiceNumber, idempotencyKey: entry.idempotencyKey,
      createdAt: entry.createdAt, attempts: entry.attempts, nextAttemptAt: entry.nextAttemptAt,
      paused: entry.paused, failure: entry.failure, warning: entry.warning, lease: entry.lease,
    })).sort((a, b) => a.createdAt - b.createdAt);
  });
}

export function enqueueProof(session: RoleSession, input: {
  deliveryId: string; invoiceNumber: string; idempotencyKey: string; photo: File; capturedAt: string; receiverName: string;
}) {
  const scope = proofScope(session);
  const entry: StoredProof = {
    ...input, scope, fileName: input.photo.name, createdAt: Date.now(), attempts: 0, nextAttemptAt: 0, paused: false,
  };
  return transaction(["drafts", "queue"], "readwrite", async (tx) => {
    if (offlineExitActive(session)) return false;
    const queue = tx.objectStore("queue");
    const key = [scope, input.deliveryId];
    if (await result(queue.getKey(key))) return false;
    await result(queue.add(entry));
    await result(tx.objectStore("drafts").delete(key));
    return true;
  });
}

export function claimProof(session: RoleSession, owner: string, now = Date.now()) {
  return transaction(["queue"], "readwrite", async (tx) => {
    if (offlineExitActive(session)) return undefined;
    const queue = tx.objectStore("queue");
    const items = await result<StoredProof[]>(queue.index("scope").getAll(proofScope(session)));
    if (items.some(({ lease }) => lease && lease.until > now)) return undefined;
    const item = items.sort((a, b) => a.createdAt - b.createdAt)
      .find((entry) => !entry.failure && !entry.paused && entry.nextAttemptAt <= now);
    if (!item) return undefined;
    item.lease = { owner, until: now + LEASE_MS };
    item.attempts += 1;
    await result(queue.put(item));
    return item;
  });
}

export type ProofOutcome =
  | { sent: true }
  | { sent: false; failure?: string; warning?: string; nextAttemptAt: number; paused?: boolean; deliveryAdvanced?: boolean };

export function settleProof(session: RoleSession, deliveryId: string, owner: string, outcome: ProofOutcome) {
  return transaction(["queue", "pages"], "readwrite", async (tx) => {
    const queue = tx.objectStore("queue");
    const key = [proofScope(session), deliveryId];
    const item = await result<StoredProof | undefined>(queue.get(key));
    if (!item || item.lease?.owner !== owner) return false;
    if (outcome.sent) {
      await result(queue.delete(key));
    } else {
      await result(queue.put({
        ...item, lease: undefined, failure: outcome.failure, warning: outcome.warning,
        paused: outcome.paused ?? false, nextAttemptAt: outcome.nextAttemptAt,
      }));
    }
    if (outcome.sent || outcome.deliveryAdvanced) {
      const pages = tx.objectStore("pages");
      const savedPages = await result<StoredPage[]>(pages.index("scope").getAll(pageScope(session)));
      for (const page of savedPages) {
        const items = page.items.filter((delivery) => delivery.id !== deliveryId);
        if (items.length !== page.items.length) await result(pages.put({ ...page, items }));
      }
    }
    return true;
  });
}

export function recoverLegacyProofs(session: RoleSession, errors: ReadonlySet<string>) {
  return transaction(["queue"], "readwrite", async (tx) => {
    const queue = tx.objectStore("queue");
    const entries = await result<StoredProof[]>(queue.index("scope").getAll(proofScope(session)));
    const now = Date.now();
    for (const entry of entries) {
      if (!entry.failure || !errors.has(entry.failure) || entry.paused || (entry.lease && entry.lease.until > now)) continue;
      await result(queue.put({ ...entry, failure: undefined, nextAttemptAt: 0 }));
    }
  });
}

export async function resumeQueue(session: RoleSession, includePaused = true) {
  await transaction(["queue"], "readwrite", async (tx) => {
    const queue = tx.objectStore("queue");
    const items = await result<StoredProof[]>(queue.index("scope").getAll(proofScope(session)));
    const now = Date.now();
    for (const item of items) {
      if (item.failure || (!includePaused && item.paused) || (item.lease && item.lease.until > now)) continue;
      await result(queue.put({ ...item, paused: false, nextAttemptAt: 0 }));
    }
  });
}

export function removeFailedProof(session: RoleSession, deliveryId: string) {
  return transaction(["queue"], "readwrite", async (tx) => {
    const queue = tx.objectStore("queue");
    const key = [proofScope(session), deliveryId];
    const item = await result<StoredProof | undefined>(queue.get(key));
    if (item?.failure) await result(queue.delete(key));
  });
}
