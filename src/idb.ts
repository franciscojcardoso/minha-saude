import { createEmptyStore, type AppStore } from './domain';

const DB_NAME = 'minha_saude_db';
const DB_VERSION = 1;
const STORE_NAME = 'kv';
const DATA_KEY = 'app_store_v1';
const SHAS_KEY = 'git_file_shas_v1';
const LEGACY_LS_KEY = 'minha_saude_store_v1';

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB indisponível neste ambiente.'));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('Erro ao abrir IndexedDB.'));
  });
}

async function idbGet<T>(key: string): Promise<T | undefined> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readonly');
    const store = tx.objectStore(STORE_NAME);
    const req = store.get(key);
    req.onsuccess = () => resolve(req.result as T | undefined);
    req.onerror = () => reject(req.error ?? new Error('Erro ao ler IndexedDB.'));
    tx.oncomplete = () => db.close();
  });
}

async function idbSet<T>(key: string, value: T): Promise<void> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    const store = tx.objectStore(STORE_NAME);
    const req = store.put(value, key);
    req.onerror = () => reject(req.error ?? new Error('Erro ao gravar IndexedDB.'));
    tx.oncomplete = () => {
      db.close();
      resolve();
    };
    tx.onerror = () => reject(tx.error ?? new Error('Erro na transação IndexedDB.'));
  });
}

function normalizeStore(parsed: Partial<AppStore> | undefined): AppStore {
  if (!parsed || typeof parsed !== 'object') return createEmptyStore();
  return {
    version: 1,
    updatedAt: parsed.updatedAt || new Date().toISOString(),
    records: Array.isArray(parsed.records) ? parsed.records : [],
    schedules: Array.isArray(parsed.schedules) ? parsed.schedules : [],
    confirmations: Array.isArray(parsed.confirmations) ? parsed.confirmations : [],
    documents: Array.isArray(parsed.documents) ? parsed.documents : [],
    deletedIds: parsed.deletedIds && typeof parsed.deletedIds === 'object' ? parsed.deletedIds : {},
  };
}

/**
 * Carrega o AppStore do IndexedDB.
 * Na primeira execução, migra automaticamente dados antigos do localStorage (se existirem).
 */
export async function loadStoreFromIdb(): Promise<AppStore> {
  try {
    const existing = await idbGet<Partial<AppStore>>(DATA_KEY);
    if (existing) {
      return normalizeStore(existing);
    }
    // Migração automática única do localStorage legado
    if (typeof localStorage !== 'undefined') {
      const legacyRaw = localStorage.getItem(LEGACY_LS_KEY);
      if (legacyRaw) {
        try {
          const migrated = normalizeStore(JSON.parse(legacyRaw) as Partial<AppStore>);
          await idbSet(DATA_KEY, migrated);
          return migrated;
        } catch {
          // Ignora JSON corrompido legado
        }
      }
    }
    return createEmptyStore();
  } catch {
    // Fallback para localStorage se IndexedDB falhar (ex: aba privada restrita)
    if (typeof localStorage !== 'undefined') {
      try {
        const raw = localStorage.getItem(LEGACY_LS_KEY);
        if (raw) return normalizeStore(JSON.parse(raw) as Partial<AppStore>);
      } catch {
        // ignore
      }
    }
    return createEmptyStore();
  }
}

export async function saveStoreToIdb(store: AppStore): Promise<void> {
  try {
    await idbSet(DATA_KEY, store);
  } catch {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(LEGACY_LS_KEY, JSON.stringify(store));
    }
  }
}

export type SyncFileCache = {
  /** path (ex: data/meta.json) -> git blob sha */
  shas: Record<string, string>;
  /** path -> último conteúdo JSON serializado sincronizado com o remoto */
  syncedContent: Record<string, string>;
};

export async function loadSyncCache(): Promise<SyncFileCache> {
  try {
    const cached = await idbGet<SyncFileCache>(SHAS_KEY);
    if (cached && typeof cached === 'object') {
      return {
        shas: cached.shas || {},
        syncedContent: cached.syncedContent || {},
      };
    }
  } catch {
    // ignore
  }
  return { shas: {}, syncedContent: {} };
}

export async function saveSyncCache(cache: SyncFileCache): Promise<void> {
  try {
    await idbSet(SHAS_KEY, cache);
  } catch {
    // ignore
  }
}
