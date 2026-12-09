export interface QueuedMemoryMutation {
  id: string;
  userId: string;
  kind: 'memory' | 'node' | 'chat_message' | 'file' | 'project';
  endpoint: string;
  method: 'POST' | 'PATCH' | 'PUT';
  body: Record<string, any>;
  createdAt: string;
  attempts: number;
  lastError?: string;
}

const QUEUE_STORAGE_KEY = 'kitest_memory_offline_queue_v1';
const DB_NAME = 'kitest_memory_core_offline';
const STORE_NAME = 'pending_mutations';

function makeClientMutationId(): string {
  return `cmut_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
}

function openOfflineDb(): Promise<IDBDatabase | null> {
  if (typeof window === 'undefined' || !('indexedDB' in window)) {
    return Promise.resolve(null);
  }
  return new Promise((resolve) => {
    try {
      const req = window.indexedDB.open(DB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME, { keyPath: 'id' });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function readQueueItems(): Promise<QueuedMemoryMutation[]> {
  const db = await openOfflineDb();
  if (db) {
    try {
      const items = await new Promise<QueuedMemoryMutation[]>((resolve) => {
        const tx = db.transaction(STORE_NAME, 'readonly');
        const store = tx.objectStore(STORE_NAME);
        const req = store.getAll();
        req.onsuccess = () => resolve((req.result || []) as QueuedMemoryMutation[]);
        req.onerror = () => resolve([]);
      });
      return items.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
    } catch {}
  }
  try {
    const raw = localStorage.getItem(QUEUE_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

async function writeQueueItems(items: QueuedMemoryMutation[]): Promise<void> {
  const db = await openOfflineDb();
  if (db) {
    try {
      await new Promise<void>((resolve) => {
        const tx = db.transaction(STORE_NAME, 'readwrite');
        const store = tx.objectStore(STORE_NAME);
        store.clear();
        for (const item of items) {
          store.put(item);
        }
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
      });
    } catch {}
  }
  try {
    localStorage.setItem(QUEUE_STORAGE_KEY, JSON.stringify(items.slice(0, 100)));
  } catch {}
}

function notifySyncUpdate(pendingCount: number, lastSyncedAt?: string) {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(
      new CustomEvent('kitest:memory_sync_updated', {
        detail: { pendingCount, lastSyncedAt: lastSyncedAt || null },
      })
    );
  }
}

export async function getPendingMemoryQueue(userId?: string): Promise<QueuedMemoryMutation[]> {
  const all = await readQueueItems();
  if (!userId) return all;
  return all.filter((q) => q.userId === userId);
}

export async function enqueueMemoryMutation(params: {
  userId: string;
  kind: QueuedMemoryMutation['kind'];
  endpoint: string;
  method?: 'POST' | 'PATCH' | 'PUT';
  body: Record<string, any>;
  lastError?: string;
}): Promise<number> {
  const existing = await readQueueItems();
  const id = String(params.body?.clientMutationId || makeClientMutationId());
  const nextBody = {
    ...params.body,
    clientMutationId: id,
  };
  const nextItem: QueuedMemoryMutation = {
    id,
    userId: params.userId,
    kind: params.kind,
    endpoint: params.endpoint,
    method: params.method || 'POST',
    body: nextBody,
    createdAt: new Date().toISOString(),
    attempts: 1,
    lastError: params.lastError,
  };
  const updated = [...existing.filter((item) => item.id !== id), nextItem];
  await writeQueueItems(updated);
  const userCount = updated.filter((item) => item.userId === params.userId).length;
  notifySyncUpdate(userCount);
  return userCount;
}

export async function flushMemoryOfflineQueue(
  userId: string,
  getHeaders: () => Promise<Record<string, string>>
): Promise<{ syncedCount: number; remainingCount: number }> {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    const pending = await getPendingMemoryQueue(userId);
    return { syncedCount: 0, remainingCount: pending.length };
  }

  const all = await readQueueItems();
  const targetItems = all.filter((item) => item.userId === userId);
  if (targetItems.length === 0) {
    return { syncedCount: 0, remainingCount: 0 };
  }

  const headers = await getHeaders();
  const remainingOthers = all.filter((item) => item.userId !== userId);
  const stillPending: QueuedMemoryMutation[] = [];
  let syncedCount = 0;

  for (const item of targetItems) {
    try {
      const res = await fetch(item.endpoint, {
        method: item.method,
        headers: {
          'Content-Type': 'application/json',
          ...headers,
        },
        body: JSON.stringify(item.body),
      });
      if (res.ok) {
        syncedCount++;
      } else if (res.status >= 400 && res.status < 500 && res.status !== 401 && res.status !== 429) {
        // Permanent validation error — drop malformed item after noting
        syncedCount += 0;
      } else {
        stillPending.push({
          ...item,
          attempts: item.attempts + 1,
          lastError: `HTTP ${res.status}`,
        });
      }
    } catch (err: any) {
      stillPending.push({
        ...item,
        attempts: item.attempts + 1,
        lastError: err?.message || 'Offline',
      });
    }
  }

  await writeQueueItems([...remainingOthers, ...stillPending]);
  notifySyncUpdate(
    stillPending.length,
    syncedCount > 0 ? new Date().toISOString() : undefined
  );
  return { syncedCount, remainingCount: stillPending.length };
}

export async function sendMemoryMutationWithQueue<T = any>(params: {
  userId: string;
  kind: QueuedMemoryMutation['kind'];
  endpoint: string;
  method?: 'POST' | 'PATCH' | 'PUT';
  body: Record<string, any>;
  getHeaders: () => Promise<Record<string, string>>;
}): Promise<{
  ok: boolean;
  queued: boolean;
  confirmedSavedAt?: string;
  data?: T;
  pendingCount?: number;
  error?: string;
}> {
  const clientMutationId = makeClientMutationId();
  const payload = { ...params.body, clientMutationId };

  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    const pendingCount = await enqueueMemoryMutation({
      userId: params.userId,
      kind: params.kind,
      endpoint: params.endpoint,
      method: params.method || 'POST',
      body: payload,
      lastError: 'Oflayn rejim',
    });
    return { ok: false, queued: true, pendingCount };
  }

  try {
    const headers = await params.getHeaders();
    const res = await fetch(params.endpoint, {
      method: params.method || 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...headers,
      },
      body: JSON.stringify(payload),
    });
    const data = await res.json().catch(() => ({}));
    if (res.ok) {
      return {
        ok: true,
        queued: false,
        confirmedSavedAt: data.confirmedSavedAt || new Date().toISOString(),
        data,
      };
    }
    if (res.status >= 500 || res.status === 429) {
      const pendingCount = await enqueueMemoryMutation({
        userId: params.userId,
        kind: params.kind,
        endpoint: params.endpoint,
        method: params.method || 'POST',
        body: payload,
        lastError: data?.error || `HTTP ${res.status}`,
      });
      return { ok: false, queued: true, pendingCount, error: data?.error };
    }
    return {
      ok: false,
      queued: false,
      error: data?.error || 'Saqlashda xatolik yuz berdi.',
    };
  } catch (err: any) {
    const pendingCount = await enqueueMemoryMutation({
      userId: params.userId,
      kind: params.kind,
      endpoint: params.endpoint,
      method: params.method || 'POST',
      body: payload,
      lastError: err?.message || 'Tarmoq uzilishi',
    });
    return { ok: false, queued: true, pendingCount, error: err?.message };
  }
}
