import type { EncryptedVaultPayload } from "../crypto/apiKeyVault";
import type { DrawRecord, RulesConfig, SavedPlayBatch } from "../engine/types";

const DB_NAME = "tiche_pwa_db";
const DB_VERSION = 1;

const STORES = {
  DRAWS_DELTA: "draws_delta",
  PLAYS: "plays",
  META: "meta",
} as const;

export interface FirebaseRuntimeConfig {
  apiKey: string;
  authDomain: string;
  projectId: string;
  storageBucket?: string;
  messagingSenderId?: string;
  appId: string;
  ownerEmail?: string;
}

// Memory fallback for environments without IndexedDB
const memDraws = new Map<string, DrawRecord>();
const memPlays = new Map<string, SavedPlayBatch>();
const memMeta = new Map<string, unknown>();

function hasIndexedDb(): boolean {
  return typeof globalThis.indexedDB !== "undefined";
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = globalThis.indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORES.DRAWS_DELTA)) {
        db.createObjectStore(STORES.DRAWS_DELTA, { keyPath: "dateIso" });
      }
      if (!db.objectStoreNames.contains(STORES.PLAYS)) {
        db.createObjectStore(STORES.PLAYS, { keyPath: "id" });
      }
      if (!db.objectStoreNames.contains(STORES.META)) {
        db.createObjectStore(STORES.META);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function getAllFromStore<T>(storeName: string): Promise<T[]> {
  if (!hasIndexedDb()) {
    if (storeName === STORES.DRAWS_DELTA) return Array.from(memDraws.values()) as unknown as T[];
    if (storeName === STORES.PLAYS) return Array.from(memPlays.values()) as unknown as T[];
    return [];
  }
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, "readonly");
    const req = tx.objectStore(storeName).getAll();
    req.onsuccess = () => resolve((req.result as T[]) ?? []);
    req.onerror = () => reject(req.error);
  });
}

async function putInStore<T>(storeName: string, value: T, key?: IDBValidKey): Promise<void> {
  if (!hasIndexedDb()) {
    if (storeName === STORES.DRAWS_DELTA) {
      const d = value as unknown as DrawRecord;
      memDraws.set(d.dateIso, d);
    } else if (storeName === STORES.PLAYS) {
      const p = value as unknown as SavedPlayBatch;
      memPlays.set(p.id, p);
    } else if (storeName === STORES.META && typeof key === "string") {
      memMeta.set(key, value);
    }
    return;
  }
  const db = await openDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(storeName, "readwrite");
    const store = tx.objectStore(storeName);
    if (key !== undefined) store.put(value, key);
    else store.put(value);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

async function getMeta<T>(key: string): Promise<T | null> {
  if (!hasIndexedDb()) {
    return (memMeta.get(key) as T | undefined) ?? null;
  }
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORES.META, "readonly");
    const req = tx.objectStore(STORES.META).get(key);
    req.onsuccess = () => resolve((req.result as T | undefined) ?? null);
    req.onerror = () => reject(req.error);
  });
}

async function deleteMeta(key: string): Promise<void> {
  if (!hasIndexedDb()) {
    memMeta.delete(key);
    return;
  }
  const db = await openDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORES.META, "readwrite");
    tx.objectStore(STORES.META).delete(key);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function getLocalDrawsDelta(): Promise<DrawRecord[]> {
  return getAllFromStore<DrawRecord>(STORES.DRAWS_DELTA);
}

export async function saveLocalDrawsDelta(draws: DrawRecord[]): Promise<void> {
  for (const draw of draws) {
    await putInStore(STORES.DRAWS_DELTA, draw);
  }
}

export async function getLocalPlays(): Promise<SavedPlayBatch[]> {
  const list = await getAllFromStore<SavedPlayBatch>(STORES.PLAYS);
  return list.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export async function saveLocalPlay(batch: SavedPlayBatch): Promise<void> {
  await putInStore(STORES.PLAYS, batch);
}

export async function deleteLocalPlay(id: string): Promise<void> {
  if (!hasIndexedDb()) {
    memPlays.delete(id);
    return;
  }
  const db = await openDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORES.PLAYS, "readwrite");
    tx.objectStore(STORES.PLAYS).delete(id);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function replaceLocalPlays(plays: SavedPlayBatch[]): Promise<void> {
  if (!hasIndexedDb()) {
    memPlays.clear();
    for (const p of plays) {
      memPlays.set(p.id, p);
    }
    return;
  }
  const db = await openDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORES.PLAYS, "readwrite");
    const store = tx.objectStore(STORES.PLAYS);
    store.clear();
    for (const p of plays) {
      store.put(p);
    }
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

const LS_VAULT_KEY = "tiche_encrypted_vault_v1";
const LS_RULES_KEY = "tiche_rules_config_v1";

export async function getLocalVault(): Promise<EncryptedVaultPayload | null> {
  try {
    const fromIdb = await getMeta<EncryptedVaultPayload>("gemini_vault");
    if (fromIdb) return fromIdb;
  } catch {
    // Fall back to localStorage below
  }
  try {
    const raw = globalThis.localStorage?.getItem(LS_VAULT_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as EncryptedVaultPayload;
    if (parsed?.version === 1 && parsed.ciphertextBase64) {
      await putInStore(STORES.META, parsed, "gemini_vault").catch(() => undefined);
      return parsed;
    }
  } catch {
    // Ignore corrupted storage
  }
  return null;
}

export async function saveLocalVault(payload: EncryptedVaultPayload): Promise<void> {
  try {
    globalThis.localStorage?.setItem(LS_VAULT_KEY, JSON.stringify(payload));
  } catch {
    // Ignore storage quota errors
  }
  await putInStore(STORES.META, payload, "gemini_vault");
}

export async function deleteLocalVault(): Promise<void> {
  try {
    globalThis.localStorage?.removeItem(LS_VAULT_KEY);
  } catch {
    // Ignore
  }
  await deleteMeta("gemini_vault");
}

export async function getLocalRulesConfig(): Promise<RulesConfig | null> {
  try {
    const fromIdb = await getMeta<RulesConfig>("rules_config");
    if (fromIdb) return fromIdb;
  } catch {
    // Fall back to localStorage below
  }
  try {
    const raw = globalThis.localStorage?.getItem(LS_RULES_KEY);
    if (!raw) return null;
    return JSON.parse(raw) as RulesConfig;
  } catch {
    return null;
  }
}

export async function saveLocalRulesConfig(config: RulesConfig): Promise<void> {
  try {
    globalThis.localStorage?.setItem(LS_RULES_KEY, JSON.stringify(config));
  } catch {
    // Ignore
  }
  await putInStore(STORES.META, config, "rules_config");
}

export async function getSavedFirebaseConfig(): Promise<FirebaseRuntimeConfig | null> {
  return getMeta<FirebaseRuntimeConfig>("firebase_runtime_config");
}

export async function saveFirebaseConfig(config: FirebaseRuntimeConfig): Promise<void> {
  await putInStore(STORES.META, config, "firebase_runtime_config");
}

export async function clearFirebaseConfig(): Promise<void> {
  await deleteMeta("firebase_runtime_config");
}
