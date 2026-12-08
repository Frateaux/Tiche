const KEYSTORE_DB = "tiche_device_keystore";
const KEYSTORE_VERSION = 1;
const STORE_KEYS = "keys";
const STORE_SESSIONS = "sessions";
const MASTER_KEY_ID = "device_master_key";
const SESSION_KEY_ID = "gemini_session";
const LS_SESSION_KEY = "tiche_device_session_v1";
const LS_PREF_KEY = "tiche_auto_unlock_enabled";

interface DeviceSessionPayload {
  ciphertextBase64: string;
  ivBase64: string;
  version: 1;
}

const memKeys = new Map<string, CryptoKey>();
const memSessions = new Map<string, DeviceSessionPayload>();

function hasIndexedDb(): boolean {
  return typeof globalThis.indexedDB !== "undefined";
}

function bytesToBase64(bytes: Uint8Array): string {
  let binary = "";
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

function base64ToBytes(base64: string): Uint8Array {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function openKeystoreDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = globalThis.indexedDB.open(KEYSTORE_DB, KEYSTORE_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_KEYS)) {
        db.createObjectStore(STORE_KEYS);
      }
      if (!db.objectStoreNames.contains(STORE_SESSIONS)) {
        db.createObjectStore(STORE_SESSIONS);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function getStoredMasterKey(): Promise<CryptoKey | null> {
  if (!hasIndexedDb()) {
    return memKeys.get(MASTER_KEY_ID) ?? null;
  }
  const db = await openKeystoreDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_KEYS, "readonly");
    const req = tx.objectStore(STORE_KEYS).get(MASTER_KEY_ID);
    req.onsuccess = () => resolve((req.result as CryptoKey | undefined) ?? null);
    req.onerror = () => reject(req.error);
  });
}

async function putStoredMasterKey(key: CryptoKey): Promise<void> {
  if (!hasIndexedDb()) {
    memKeys.set(MASTER_KEY_ID, key);
    return;
  }
  const db = await openKeystoreDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_KEYS, "readwrite");
    tx.objectStore(STORE_KEYS).put(key, MASTER_KEY_ID);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

async function getOrCreateDeviceMasterKey(): Promise<CryptoKey> {
  const existing = await getStoredMasterKey();
  if (existing) return existing;

  const subtle = globalThis.crypto?.subtle;
  if (!subtle) {
    throw new Error("Web Crypto API non disponibile.");
  }

  const key = await subtle.generateKey(
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"]
  );
  await putStoredMasterKey(key);
  return key;
}

async function saveSessionPayload(payload: DeviceSessionPayload): Promise<void> {
  try {
    globalThis.localStorage?.setItem(LS_SESSION_KEY, JSON.stringify(payload));
  } catch {
    // Ignore storage quota / private mode errors
  }

  if (!hasIndexedDb()) {
    memSessions.set(SESSION_KEY_ID, payload);
    return;
  }

  const db = await openKeystoreDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_SESSIONS, "readwrite");
    tx.objectStore(STORE_SESSIONS).put(payload, SESSION_KEY_ID);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

async function loadSessionPayload(): Promise<DeviceSessionPayload | null> {
  if (hasIndexedDb()) {
    try {
      const db = await openKeystoreDb();
      const fromIdb = await new Promise<DeviceSessionPayload | null>((resolve, reject) => {
        const tx = db.transaction(STORE_SESSIONS, "readonly");
        const req = tx.objectStore(STORE_SESSIONS).get(SESSION_KEY_ID);
        req.onsuccess = () => resolve((req.result as DeviceSessionPayload | undefined) ?? null);
        req.onerror = () => reject(req.error);
      });
      if (fromIdb) return fromIdb;
    } catch {
      // Fallback to localStorage below
    }
  } else {
    const mem = memSessions.get(SESSION_KEY_ID);
    if (mem) return mem;
  }

  try {
    const raw = globalThis.localStorage?.getItem(LS_SESSION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as DeviceSessionPayload;
    return parsed?.version === 1 && parsed.ciphertextBase64 && parsed.ivBase64 ? parsed : null;
  } catch {
    return null;
  }
}

export function isAutoUnlockEnabled(): boolean {
  try {
    const raw = globalThis.localStorage?.getItem(LS_PREF_KEY);
    if (raw === null || raw === undefined) return true;
    return raw !== "false";
  } catch {
    return true;
  }
}

export function setAutoUnlockEnabled(enabled: boolean): void {
  try {
    globalThis.localStorage?.setItem(LS_PREF_KEY, enabled ? "true" : "false");
  } catch {
    // Ignore
  }
}

/**
 * Encrypts the unlocked API key with a non-extractable device AES-GCM CryptoKey
 * so page reloads restore the active session without asking for the PIN again.
 */
export async function saveDeviceRememberedKey(plainApiKey: string): Promise<void> {
  const cleanKey = plainApiKey.trim();
  if (!cleanKey || !globalThis.crypto?.subtle) return;

  const masterKey = await getOrCreateDeviceMasterKey();
  const iv = globalThis.crypto.getRandomValues(new Uint8Array(12));
  const encoded = new TextEncoder().encode(cleanKey);
  const cipherBuffer = await globalThis.crypto.subtle.encrypt(
    { name: "AES-GCM", iv: iv as BufferSource },
    masterKey,
    encoded
  );

  await saveSessionPayload({
    ciphertextBase64: bytesToBase64(new Uint8Array(cipherBuffer)),
    ivBase64: bytesToBase64(iv),
    version: 1,
  });
}

/**
 * Restores the remembered API key on page load using the non-extractable device key.
 */
export async function loadDeviceRememberedKey(): Promise<string | null> {
  if (!isAutoUnlockEnabled() || !globalThis.crypto?.subtle) return null;

  try {
    const masterKey = await getStoredMasterKey();
    const session = await loadSessionPayload();
    if (!masterKey || !session) return null;

    const decrypted = await globalThis.crypto.subtle.decrypt(
      { name: "AES-GCM", iv: base64ToBytes(session.ivBase64) as BufferSource },
      masterKey,
      base64ToBytes(session.ciphertextBase64) as BufferSource
    );
    const text = new TextDecoder().decode(decrypted).trim();
    return text || null;
  } catch {
    return null;
  }
}

/**
 * Removes the remembered session token from localStorage and IndexedDB.
 */
export async function clearDeviceRememberedKey(): Promise<void> {
  try {
    globalThis.localStorage?.removeItem(LS_SESSION_KEY);
  } catch {
    // Ignore
  }

  memSessions.delete(SESSION_KEY_ID);

  if (!hasIndexedDb()) return;
  try {
    const db = await openKeystoreDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_SESSIONS, "readwrite");
      tx.objectStore(STORE_SESSIONS).delete(SESSION_KEY_ID);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    // Ignore
  }
}
