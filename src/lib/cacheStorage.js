const DB_NAME = 'agent_ai_cache_db';
const DB_VERSION = 1;
const STORE_NAME = 'items';
const AUTOSAVE_PREFIX = 'agent_ai_cache_autosave_';

function hasIndexedDb() {
  return typeof window !== 'undefined' && typeof window.indexedDB !== 'undefined';
}

function openCacheDb() {
  return new Promise((resolve, reject) => {
    if (!hasIndexedDb()) {
      reject(new Error('IndexedDB not available'));
      return;
    }
    const req = window.indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        const store = db.createObjectStore(STORE_NAME, { keyPath: 'id' });
        store.createIndex('by_user', 'userId', { unique: false });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('Failed to open Cache Storage'));
  });
}

export function getCacheAutoSaveEnabled(userId = 'default') {
  if (typeof window === 'undefined') return true;
  try {
    const raw = localStorage.getItem(`${AUTOSAVE_PREFIX}${userId || 'default'}`);
    if (raw === null) return true;
    return raw !== 'false';
  } catch {
    return true;
  }
}

export function setCacheAutoSaveEnabled(userId = 'default', enabled = true) {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(`${AUTOSAVE_PREFIX}${userId || 'default'}`, enabled ? 'true' : 'false');
  } catch {
    // Ignore storage errors
  }
}

export function estimateItemBytes(item) {
  if (!item) return 0;
  let bytes = 0;
  if (typeof item.dataUrl === 'string') {
    bytes += item.dataUrl.length;
  }
  if (typeof item.textContent === 'string') {
    bytes += new Blob([item.textContent]).size;
  }
  return Math.max(bytes, Number(item.size) || 256);
}

export function formatStorageSize(bytes = 0) {
  const val = Math.max(0, Number(bytes) || 0);
  if (val < 1024) return `${val} B`;
  if (val < 1024 * 1024) return `${(val / 1024).toFixed(1)} KB`;
  if (val < 1024 * 1024 * 1024) return `${(val / (1024 * 1024)).toFixed(2)} MB`;
  return `${(val / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

export async function listCacheItems(userId = 'default') {
  if (!hasIndexedDb()) {
    return { items: [], usedBytes: 0 };
  }
  try {
    const db = await openCacheDb();
    const safeUser = String(userId || 'default');
    const items = await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const index = store.index('by_user');
      const req = index.getAll(IDBKeyRange.only(safeUser));
      req.onsuccess = () => resolve(Array.isArray(req.result) ? req.result : []);
      req.onerror = () => reject(req.error);
    });
    db.close();

    const sorted = [...items].sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
    const usedBytes = sorted.reduce((sum, it) => sum + (Number(it.size) || 0), 0);
    return { items: sorted, usedBytes };
  } catch {
    return { items: [], usedBytes: 0 };
  }
}

/**
 * Save/upsert a file or generated artifact into user-scoped IndexedDB Cache Storage,
 * enforcing the member's storageLimitMb via oldest-first FIFO eviction.
 */
export async function saveCacheItem(
  userId = 'default',
  rawItem = {},
  storageLimitMb = 100,
  { force = false } = {}
) {
  if (!hasIndexedDb()) return { saved: false, reason: 'unsupported' };
  const safeUser = String(userId || 'default');
  if (!force && !getCacheAutoSaveEnabled(safeUser)) {
    return { saved: false, reason: 'disabled' };
  }

  const maxBytes = Math.max(10, Number(storageLimitMb) || 100) * 1024 * 1024;
  const now = Date.now();
  const byteSize = estimateItemBytes(rawItem);

  if (byteSize > maxBytes) {
    return { saved: false, reason: 'exceeds_limit' };
  }

  const record = {
    id:
      String(rawItem.id || '').trim() ||
      `${safeUser}-${now}-${Math.random().toString(36).slice(2, 8)}`,
    userId: safeUser,
    category: rawItem.category || 'upload',
    kind: rawItem.kind || 'text',
    name: String(rawItem.name || 'Item').slice(0, 120),
    subtitle: String(rawItem.subtitle || '').slice(0, 40),
    size: byteSize,
    ...(rawItem.dataUrl ? { dataUrl: rawItem.dataUrl } : {}),
    ...(rawItem.textContent ? { textContent: rawItem.textContent } : {}),
    createdAt: Number(rawItem.createdAt) || now,
    updatedAt: now,
  };

  try {
    const db = await openCacheDb();
    const currentItems = await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const index = tx.objectStore(STORE_NAME).index('by_user');
      const req = index.getAll(IDBKeyRange.only(safeUser));
      req.onsuccess = () => resolve(Array.isArray(req.result) ? req.result : []);
      req.onerror = () => reject(req.error);
    });

    const filteredExisting = currentItems.filter((it) => it.id !== record.id);
    // Oldest first for FIFO eviction
    filteredExisting.sort((a, b) => (a.updatedAt || 0) - (b.updatedAt || 0));

    let totalBytes =
      filteredExisting.reduce((sum, it) => sum + (Number(it.size) || 0), 0) + byteSize;
    const idsToEvict = [];
    while (totalBytes > maxBytes && filteredExisting.length > 0) {
      const oldest = filteredExisting.shift();
      if (oldest) {
        idsToEvict.push(oldest.id);
        totalBytes -= Number(oldest.size) || 0;
      }
    }

    await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      for (const oldId of idsToEvict) {
        store.delete(oldId);
      }
      store.put(record);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });

    db.close();
    return { saved: true, evictedCount: idsToEvict.length, item: record };
  } catch {
    return { saved: false, reason: 'error' };
  }
}

export async function deleteCacheItem(id) {
  if (!hasIndexedDb() || !id) return false;
  try {
    const db = await openCacheDb();
    await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).delete(id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
    return true;
  } catch {
    return false;
  }
}

export async function clearUserCache(userId = 'default') {
  if (!hasIndexedDb()) return false;
  const safeUser = String(userId || 'default');
  try {
    const db = await openCacheDb();
    const items = await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).index('by_user').getAllKeys(IDBKeyRange.only(safeUser));
      req.onsuccess = () => resolve(Array.isArray(req.result) ? req.result : []);
      req.onerror = () => reject(req.error);
    });
    await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      for (const key of items) {
        store.delete(key);
      }
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
    return true;
  } catch {
    return false;
  }
}
