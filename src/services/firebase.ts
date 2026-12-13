import { getApp, getApps, initializeApp, type FirebaseApp } from "firebase/app";
import {
  GoogleAuthProvider,
  getAuth,
  getRedirectResult,
  onAuthStateChanged,
  signInWithPopup,
  signInWithRedirect,
  signOut,
  type Auth,
  type User,
} from "firebase/auth";
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  getFirestore,
  onSnapshot,
  orderBy,
  query,
  setDoc,
  where,
  writeBatch,
  type Firestore,
} from "firebase/firestore";
import type { EncryptedVaultPayload } from "../crypto/apiKeyVault";
import type { DrawRecord, RulesConfig, SavedPlayBatch } from "../engine/types";
import type { FirebaseRuntimeConfig } from "./localDb";

export interface FirebaseContextState {
  configured: boolean;
  app: FirebaseApp | null;
  auth: Auth | null;
  db: Firestore | null;
  ownerEmailHint?: string;
}

let cachedContext: FirebaseContextState = {
  configured: false,
  app: null,
  auth: null,
  db: null,
};

const DEFAULT_PUBLIC_FIREBASE_CONFIG: FirebaseRuntimeConfig = {
  apiKey: "AIzaSyAtCQTW_C08SOSmw-hKxGNnB_77dyhOVFs",
  authDomain: "tiche-1dff3.firebaseapp.com",
  projectId: "tiche-1dff3",
  storageBucket: "tiche-1dff3.firebasestorage.app",
  messagingSenderId: "770098996538",
  appId: "1:770098996538:web:d74633178c2c09e4a61c03",
  ownerEmail: "beniamino.boiano@gmail.com",
};

export function getEnvFirebaseConfig(): FirebaseRuntimeConfig | null {
  const apiKey = import.meta.env.VITE_FIREBASE_API_KEY?.trim();
  const authDomain = import.meta.env.VITE_FIREBASE_AUTH_DOMAIN?.trim();
  const projectId = import.meta.env.VITE_FIREBASE_PROJECT_ID?.trim();
  const appId = import.meta.env.VITE_FIREBASE_APP_ID?.trim();
  if (!apiKey || !authDomain || !projectId || !appId) {
    return DEFAULT_PUBLIC_FIREBASE_CONFIG;
  }
  return {
    apiKey,
    authDomain,
    projectId,
    storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET?.trim() || undefined,
    messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID?.trim() || undefined,
    appId,
    ownerEmail: import.meta.env.VITE_OWNER_EMAIL?.trim() || undefined,
  };
}

export function formatFirebaseAuthError(err: unknown): string {
  const code = (err as { code?: string })?.code ?? "";
  const msg = err instanceof Error ? err.message : String(err);
  if (code === "auth/unauthorized-domain" || msg.includes("unauthorized-domain")) {
    return "Dominio non autorizzato per il Login Google: apri l'app da https://tiche-1dff3.web.app oppure aggiungi questo dominio in Firebase Console -> Authentication -> Impostazioni -> Domini autorizzati.";
  }
  if (code === "auth/popup-closed-by-user") {
    return "Finestra di accesso Google chiusa prima del completamento.";
  }
  if (code === "permission-denied" || msg.toLowerCase().includes("permission")) {
    return "Permesso negato su Cloud Firestore: verifica di aver effettuato l'accesso con il tuo account Google proprietario.";
  }
  return msg;
}

export function initFirebaseClient(runtimeConfig?: FirebaseRuntimeConfig | null): FirebaseContextState {
  const cfg = runtimeConfig ?? getEnvFirebaseConfig();
  if (!cfg || !cfg.apiKey || !cfg.projectId || !cfg.appId || !cfg.authDomain) {
    cachedContext = { configured: false, app: null, auth: null, db: null };
    return cachedContext;
  }

  const resolvedAuthDomain =
    typeof window !== "undefined" && window.location.hostname === "tiche-1dff3.web.app"
      ? "tiche-1dff3.web.app"
      : cfg.authDomain;

  const app = getApps().length > 0 ? getApp() : initializeApp({
    apiKey: cfg.apiKey,
    authDomain: resolvedAuthDomain,
    projectId: cfg.projectId,
    storageBucket: cfg.storageBucket,
    messagingSenderId: cfg.messagingSenderId,
    appId: cfg.appId,
  });

  const auth = getAuth(app);
  void getRedirectResult(auth).catch(() => undefined);
  const db = getFirestore(app);
  cachedContext = {
    configured: true,
    app,
    auth,
    db,
    ownerEmailHint: cfg.ownerEmail,
  };
  return cachedContext;
}

export function getFirebaseContext(): FirebaseContextState {
  return cachedContext;
}

export function subscribeAuthState(cb: (user: User | null) => void): () => void {
  if (!cachedContext.auth) return () => undefined;
  return onAuthStateChanged(cachedContext.auth, cb);
}

export async function signInOwnerWithGoogle(): Promise<User | null> {
  if (!cachedContext.auth) {
    throw new Error("Firebase non configurato. Inserisci prima i dati del progetto Firebase.");
  }
  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({ prompt: "select_account" });
  try {
    const cred = await signInWithPopup(cachedContext.auth, provider);
    return cred.user;
  } catch (err) {
    const code = (err as { code?: string })?.code ?? "";
    if (
      code === "auth/popup-blocked" ||
      code === "auth/operation-not-supported-in-this-environment"
    ) {
      await signInWithRedirect(cachedContext.auth, provider);
      return null;
    }
    throw err;
  }
}

export async function signOutOwner(): Promise<void> {
  if (cachedContext.auth) {
    await signOut(cachedContext.auth);
  }
}

/**
 * Verifies ownership against /config/access or initializes ownership on first login.
 */
export async function ensureOwnerAccess(user: User): Promise<{ authorized: boolean; ownerEmail?: string }> {
  if (!cachedContext.db) return { authorized: false };
  if (!user.emailVerified || !user.email) {
    return { authorized: false };
  }

  const accessRef = doc(cachedContext.db, "config", "access");
  const snap = await getDoc(accessRef);

  if (!snap.exists()) {
    const hint = cachedContext.ownerEmailHint?.toLowerCase();
    if (hint && user.email.toLowerCase() !== hint) {
      return { authorized: false, ownerEmail: hint };
    }
    await setDoc(accessRef, {
      ownerUid: user.uid,
      ownerEmail: user.email,
      createdAt: new Date().toISOString(),
    });
    return { authorized: true, ownerEmail: user.email };
  }

  const data = snap.data() as {
    ownerUid?: string;
    ownerEmail?: string;
    allowedUids?: string[];
  };
  const allowed =
    data.ownerUid === user.uid ||
    (Array.isArray(data.allowedUids) && data.allowedUids.includes(user.uid));
  return { authorized: allowed, ownerEmail: data.ownerEmail };
}

export async function loadDrawsDeltaFromCloud(afterDateIso: string): Promise<DrawRecord[]> {
  if (!cachedContext.db || !cachedContext.auth?.currentUser) return [];
  const drawsRef = collection(cachedContext.db, "draws");
  const q = query(drawsRef, where("dateIso", ">", afterDateIso), orderBy("dateIso", "desc"));
  const snap = await getDocs(q);
  const results: DrawRecord[] = [];
  snap.forEach((docSnap) => {
    const d = docSnap.data() as DrawRecord;
    if (d && Array.isArray(d.numbers) && d.numbers.length === 6) {
      results.push({
        dateIso: d.dateIso,
        dateDisplay: d.dateDisplay,
        concorso: d.concorso ?? null,
        numbers: d.numbers,
        jolly: d.jolly ?? null,
        superStar: d.superStar ?? null,
        source: d.source ?? "firestore",
        sourceUrl: d.sourceUrl,
      });
    }
  });
  return results;
}

export async function saveDrawsToCloud(draws: DrawRecord[]): Promise<void> {
  if (!cachedContext.db || !cachedContext.auth?.currentUser || draws.length === 0) return;
  const batch = writeBatch(cachedContext.db);
  const nowIso = new Date().toISOString();

  for (const d of draws) {
    const ref = doc(cachedContext.db, "draws", d.dateIso);
    const payload: Record<string, unknown> = {
      dateIso: d.dateIso,
      dateDisplay: d.dateDisplay,
      concorso: d.concorso ?? null,
      numbers: [...d.numbers].sort((a, b) => a - b),
      jolly: d.jolly ?? null,
      superStar: d.superStar ?? null,
      source: d.source ?? "gemini_search",
      updatedAt: nowIso,
    };
    if (d.sourceUrl) {
      payload.sourceUrl = d.sourceUrl;
    }
    batch.set(ref, payload, { merge: true });
  }

  await batch.commit();
}

export async function loadVaultFromCloud(uid: string): Promise<EncryptedVaultPayload | null> {
  if (!cachedContext.db) return null;
  const ref = doc(cachedContext.db, "users", uid, "vault", "gemini");
  const snap = await getDoc(ref);
  if (!snap.exists()) return null;
  return snap.data() as EncryptedVaultPayload;
}

export async function saveVaultToCloud(uid: string, payload: EncryptedVaultPayload): Promise<void> {
  if (!cachedContext.db) return;
  const ref = doc(cachedContext.db, "users", uid, "vault", "gemini");
  await setDoc(ref, {
    ciphertextBase64: payload.ciphertextBase64,
    saltBase64: payload.saltBase64,
    ivBase64: payload.ivBase64,
    iterations: payload.iterations,
    version: payload.version,
    updatedAt: payload.updatedAt,
  });
}

export async function deleteVaultFromCloud(uid: string): Promise<void> {
  if (!cachedContext.db) return;
  const ref = doc(cachedContext.db, "users", uid, "vault", "gemini");
  await deleteDoc(ref);
}

export async function loadPlaysFromCloud(uid: string): Promise<SavedPlayBatch[]> {
  if (!cachedContext.db) return [];
  const colRef = collection(cachedContext.db, "users", uid, "plays");
  const q = query(colRef, orderBy("createdAt", "desc"));
  const snap = await getDocs(q);
  const list: SavedPlayBatch[] = [];
  snap.forEach((docSnap) => {
    list.push(docSnap.data() as SavedPlayBatch);
  });
  return list;
}

export async function savePlayToCloud(uid: string, play: SavedPlayBatch): Promise<void> {
  if (!cachedContext.db) return;
  const ref = doc(cachedContext.db, "users", uid, "plays", play.id);
  const payload: Record<string, unknown> = {
    id: play.id,
    createdAt: play.createdAt,
    profileId: play.profileId,
    strategy: play.strategy,
    includeSuperStar: play.includeSuperStar,
    lines: play.lines,
  };
  if (play.coverageMode) {
    payload.coverageMode = play.coverageMode;
  }
  if (play.note) {
    payload.note = play.note.slice(0, 1000);
  }
  await setDoc(ref, payload);
}

export async function deletePlayFromCloud(uid: string, playId: string): Promise<void> {
  if (!cachedContext.db) return;
  const ref = doc(cachedContext.db, "users", uid, "plays", playId);
  await deleteDoc(ref);
}

export async function loadRulesFromCloud(uid: string): Promise<RulesConfig | null> {
  if (!cachedContext.db) return null;
  const ref = doc(cachedContext.db, "users", uid, "settings", "rules");
  const snap = await getDoc(ref);
  if (!snap.exists()) return null;
  const data = snap.data() as { rules?: RulesConfig };
  return data.rules ?? null;
}

export async function saveRulesToCloud(uid: string, config: RulesConfig): Promise<void> {
  if (!cachedContext.db) return;
  const ref = doc(cachedContext.db, "users", uid, "settings", "rules");
  await setDoc(ref, {
    profileId: config.profileId,
    rules: config,
    updatedAt: new Date().toISOString(),
  });
}

export function subscribePlaysFromCloud(
  uid: string,
  onData: (plays: SavedPlayBatch[]) => void,
  onError?: (err: Error) => void
): () => void {
  if (!cachedContext.db) return () => undefined;
  const colRef = collection(cachedContext.db, "users", uid, "plays");
  const q = query(colRef, orderBy("createdAt", "desc"));
  return onSnapshot(
    q,
    (snap) => {
      const list: SavedPlayBatch[] = [];
      snap.forEach((docSnap) => {
        list.push(docSnap.data() as SavedPlayBatch);
      });
      onData(list);
    },
    (err) => onError?.(err)
  );
}

export function subscribeRulesFromCloud(
  uid: string,
  onData: (config: RulesConfig | null) => void,
  onError?: (err: Error) => void
): () => void {
  if (!cachedContext.db) return () => undefined;
  const ref = doc(cachedContext.db, "users", uid, "settings", "rules");
  return onSnapshot(
    ref,
    (snap) => {
      if (!snap.exists()) {
        onData(null);
        return;
      }
      const data = snap.data() as { rules?: RulesConfig };
      onData(data.rules ?? null);
    },
    (err) => onError?.(err)
  );
}

export function subscribeDrawsDeltaFromCloud(
  afterDateIso: string,
  onData: (draws: DrawRecord[]) => void,
  onError?: (err: Error) => void
): () => void {
  if (!cachedContext.db) return () => undefined;
  const drawsRef = collection(cachedContext.db, "draws");
  const q = query(drawsRef, where("dateIso", ">", afterDateIso), orderBy("dateIso", "desc"));
  return onSnapshot(
    q,
    (snap) => {
      const results: DrawRecord[] = [];
      snap.forEach((docSnap) => {
        const d = docSnap.data() as DrawRecord;
        if (d && Array.isArray(d.numbers) && d.numbers.length === 6) {
          results.push({
            dateIso: d.dateIso,
            dateDisplay: d.dateDisplay,
            concorso: d.concorso ?? null,
            numbers: d.numbers,
            jolly: d.jolly ?? null,
            superStar: d.superStar ?? null,
            source: d.source ?? "firestore",
            sourceUrl: d.sourceUrl,
          });
        }
      });
      onData(results);
    },
    (err) => onError?.(err)
  );
}
