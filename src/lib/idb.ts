import type { AppSettings, ChatSession } from '@/types/chat';

const DB_NAME = 'ai-bento-chat-db';
const DB_VERSION = 1;
const SESSIONS_STORE = 'sessions';
const SETTINGS_STORE = 'settings';

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);

    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(SESSIONS_STORE)) {
        db.createObjectStore(SESSIONS_STORE, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(SETTINGS_STORE)) {
        db.createObjectStore(SETTINGS_STORE, { keyPath: 'id' });
      }
    };

    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function runTx<T>(
  storeName: string,
  mode: IDBTransactionMode,
  action: (store: IDBObjectStore, resolve: (value: T) => void, reject: (error?: unknown) => void) => void
): Promise<T> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, mode);
    const store = tx.objectStore(storeName);
    action(store, resolve, reject);
    tx.oncomplete = () => db.close();
    tx.onerror = () => reject(tx.error);
  });
}

export async function getAllSessions(): Promise<ChatSession[]> {
  return runTx<ChatSession[]>(SESSIONS_STORE, 'readonly', (store, resolve, reject) => {
    const request = store.getAll();
    request.onsuccess = () => {
      const rows = (request.result ?? []) as ChatSession[];
      resolve(rows.sort((a, b) => +new Date(b.updatedAt) - +new Date(a.updatedAt)));
    };
    request.onerror = () => reject(request.error);
  });
}

export async function putSession(session: ChatSession): Promise<void> {
  return runTx<void>(SESSIONS_STORE, 'readwrite', (store, resolve, reject) => {
    const request = store.put(session);
    request.onsuccess = () => resolve();
    request.onerror = () => reject(request.error);
  });
}

export async function deleteSessionById(sessionId: string): Promise<void> {
  return runTx<void>(SESSIONS_STORE, 'readwrite', (store, resolve, reject) => {
    const request = store.delete(sessionId);
    request.onsuccess = () => resolve();
    request.onerror = () => reject(request.error);
  });
}

export async function getSettings(): Promise<AppSettings | null> {
  return runTx<AppSettings | null>(SETTINGS_STORE, 'readonly', (store, resolve, reject) => {
    const request = store.get('app-settings');
    request.onsuccess = () => {
      const payload = request.result as { id: string; value: AppSettings } | undefined;
      resolve(payload?.value ?? null);
    };
    request.onerror = () => reject(request.error);
  });
}

export async function putSettings(value: AppSettings): Promise<void> {
  return runTx<void>(SETTINGS_STORE, 'readwrite', (store, resolve, reject) => {
    const request = store.put({ id: 'app-settings', value });
    request.onsuccess = () => resolve();
    request.onerror = () => reject(request.error);
  });
}
