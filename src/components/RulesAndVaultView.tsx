import { useState } from "react";
import {
  Cloud,
  KeyRound,
  Lock,
  LogIn,
  LogOut,
  RotateCcw,
  Shield,
  Smartphone,
  Trash2,
  Unlock,
} from "lucide-react";
import type { EncryptedVaultPayload } from "../crypto/apiKeyVault";
import { PROFILE_META, RULE_DEFINITIONS } from "../engine/rules";
import type {
  CombinationSpaceEstimate,
  ProfileId,
  RuleCategory,
  RuleId,
  RulesConfig,
} from "../engine/types";
import type { FirebaseRuntimeConfig } from "../services/localDb";

interface RulesAndVaultViewProps {
  rulesConfig: RulesConfig;
  spaceEstimate: CombinationSpaceEstimate | null;
  onSelectProfile: (p: Exclude<ProfileId, "custom">) => void;
  onToggleRule: (id: RuleId) => void;
  onResetDefaultRules: () => void;
  vaultPayload: EncryptedVaultPayload | null;
  vaultUnlocked: boolean;
  autoUnlockOnDevice: boolean;
  onToggleAutoUnlock: (enabled: boolean) => Promise<void>;
  onSaveVaultKey: (apiKey: string, pin: string, rememberOnDevice: boolean) => Promise<void>;
  onUnlockVault: (pin: string, rememberOnDevice: boolean) => Promise<void>;
  onLockVault: () => void;
  onDeleteVault: () => Promise<void>;
  firebaseConfigured: boolean;
  userEmail: string | null;
  ownerAuthorized: boolean;
  onSignInGoogle: () => Promise<void>;
  onSignOut: () => Promise<void>;
  onSaveFirebaseConfig: (cfg: FirebaseRuntimeConfig) => Promise<void>;
  onClearFirebaseConfig: () => Promise<void>;
}

const CATEGORY_LABELS: Record<RuleCategory, string> = {
  history: "Memoria Storica & Diversificazione",
  geometry: "Sequenze, Somma & Geometria",
  distribution: "Distribuzione sul Tabellone (1–90)",
  patterns: "Pattern Lottologici & Ritardi",
};

export function RulesAndVaultView({
  rulesConfig,
  spaceEstimate,
  onSelectProfile,
  onToggleRule,
  onResetDefaultRules,
  vaultPayload,
  vaultUnlocked,
  autoUnlockOnDevice,
  onToggleAutoUnlock,
  onSaveVaultKey,
  onUnlockVault,
  onLockVault,
  onDeleteVault,
  firebaseConfigured,
  userEmail,
  ownerAuthorized,
  onSignInGoogle,
  onSignOut,
  onSaveFirebaseConfig,
  onClearFirebaseConfig,
}: RulesAndVaultViewProps) {
  const [apiKeyInput, setApiKeyInput] = useState("");
  const [pinInput, setPinInput] = useState("");
  const [unlockPin, setUnlockPin] = useState("");
  const [vaultBusy, setVaultBusy] = useState(false);
  const [vaultMsg, setVaultMsg] = useState<{ type: "ok" | "err"; text: string } | null>(null);
  const [showEditVaultForm, setShowEditVaultForm] = useState(false);

  const [fbJsonText, setFbJsonText] = useState("");
  const [fbOwnerEmail, setFbOwnerEmail] = useState("");
  const [fbMsg, setFbMsg] = useState<string | null>(null);
  const [showFbSetup, setShowFbSetup] = useState(false);

  const handleSaveVault = async (e: React.FormEvent) => {
    e.preventDefault();
    setVaultBusy(true);
    setVaultMsg(null);
    try {
      await onSaveVaultKey(apiKeyInput, pinInput, autoUnlockOnDevice);
      setApiKeyInput("");
      setPinInput("");
      setShowEditVaultForm(false);
      setVaultMsg({
        type: "ok",
        text: "Chiave cifrata AES-256-GCM salvata. Rimarrà memorizzata e attiva anche dopo l'aggiornamento della pagina.",
      });
    } catch (err) {
      setVaultMsg({
        type: "err",
        text: err instanceof Error ? err.message : "Errore durante la cifratura.",
      });
    } finally {
      setVaultBusy(false);
    }
  };

  const handleUnlock = async (e: React.FormEvent) => {
    e.preventDefault();
    setVaultBusy(true);
    setVaultMsg(null);
    try {
      await onUnlockVault(unlockPin, autoUnlockOnDevice);
      setUnlockPin("");
      setVaultMsg({
        type: "ok",
        text: autoUnlockOnDevice
          ? "Vault sbloccato e memorizzato in modo sicuro su questo dispositivo."
          : "Vault sbloccato solo per questa sessione.",
      });
    } catch (err) {
      setVaultMsg({
        type: "err",
        text: err instanceof Error ? err.message : "PIN errato.",
      });
    } finally {
      setVaultBusy(false);
    }
  };

  const handleSaveFirebaseJson = async (e: React.FormEvent) => {
    e.preventDefault();
    setFbMsg(null);
    try {
      const parsed = JSON.parse(fbJsonText) as Partial<FirebaseRuntimeConfig>;
      if (!parsed.apiKey || !parsed.authDomain || !parsed.projectId || !parsed.appId) {
        throw new Error("JSON incompleto: servono apiKey, authDomain, projectId e appId.");
      }
      await onSaveFirebaseConfig({
        apiKey: parsed.apiKey,
        authDomain: parsed.authDomain,
        projectId: parsed.projectId,
        storageBucket: parsed.storageBucket,
        messagingSenderId: parsed.messagingSenderId,
        appId: parsed.appId,
        ownerEmail: fbOwnerEmail.trim() || undefined,
      });
      setFbJsonText("");
      setShowFbSetup(false);
      setFbMsg("Configurazione Firebase salvata! Ora puoi effettuare il Login con Google.");
    } catch (err) {
      setFbMsg(err instanceof Error ? err.message : "JSON Firebase non valido.");
    }
  };

  const activeCount = Object.values(rulesConfig.enabled).filter(Boolean).length;

  return (
    <div className="space-y-5">
      {/* 1. Encrypted Gemini Vault */}
      <section className="rounded-2xl border border-indigo-400/30 bg-slate-900/85 p-4 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <KeyRound className="h-5 w-5 text-indigo-400" />
            <div>
              <h2 className="text-sm font-bold text-white">Vault Crittografico Gemini API</h2>
              <p className="text-[11px] text-slate-400">
                Cifratura locale AES-256-GCM + PBKDF2 (600.000 iterazioni)
              </p>
            </div>
          </div>
          <span
            className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
              vaultUnlocked
                ? "bg-emerald-500/20 text-emerald-300 ring-1 ring-emerald-400/40"
                : vaultPayload
                  ? "bg-amber-400/20 text-amber-200 ring-1 ring-amber-400/40"
                  : "bg-slate-800 text-slate-400"
            }`}
          >
            {vaultUnlocked ? "Sbloccato in RAM" : vaultPayload ? "Bloccato" : "Non configurato"}
          </span>
        </div>

        {vaultPayload && !vaultUnlocked && (
          <form onSubmit={handleUnlock} className="flex flex-col sm:flex-row gap-2">
            <input
              type="password"
              value={unlockPin}
              onChange={(e) => setUnlockPin(e.target.value)}
              placeholder="Inserisci PIN / Passphrase per sbloccare"
              className="flex-1 min-h-[44px] rounded-xl bg-slate-950 px-3 text-sm text-white ring-1 ring-white/15 focus:outline-none focus:ring-indigo-400"
            />
            <button
              type="submit"
              disabled={vaultBusy}
              className="min-h-[44px] inline-flex items-center justify-center gap-2 rounded-xl bg-indigo-500 px-4 text-xs font-bold text-white"
            >
              <Unlock className="h-4 w-4" />
              Sblocca
            </button>
          </form>
        )}

        {vaultUnlocked && (
          <div className="space-y-2.5">
            <div className="rounded-xl bg-emerald-500/15 border border-emerald-400/35 px-3 py-2.5 text-xs text-emerald-200">
              <p className="font-bold">Chiave API Gemini memorizzata e attiva</p>
              <p className="text-[11px] text-emerald-300/80 mt-0.5">
                {ownerAuthorized
                  ? "Sincronizzata su Cloud Firebase (disponibile automaticamente su tutti i tuoi dispositivi)."
                  : firebaseConfigured && !userEmail
                    ? "Salvata su questo dispositivo. Accedi con Google qui sotto per sincronizzarla anche su Cloud e smartphone."
                    : "Salvata localmente in modo cifrato su questo dispositivo."}
              </p>
            </div>

            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={onLockVault}
                className="min-h-[42px] inline-flex items-center gap-1.5 rounded-xl bg-slate-800 px-3.5 text-xs font-bold text-slate-200 ring-1 ring-white/10"
              >
                <Lock className="h-4 w-4 text-amber-300" />
                Blocca Sessione
              </button>
              <button
                type="button"
                onClick={() => setShowEditVaultForm((v) => !v)}
                className="min-h-[42px] rounded-xl bg-slate-800 px-3.5 text-xs font-bold text-indigo-200 ring-1 ring-indigo-400/30"
              >
                {showEditVaultForm ? "Chiudi Modifica" : "Cambia Chiave / PIN"}
              </button>
              <button
                type="button"
                onClick={onDeleteVault}
                className="min-h-[42px] inline-flex items-center gap-1.5 rounded-xl bg-rose-500/15 px-3.5 text-xs font-bold text-rose-200 ring-1 ring-rose-500/30"
              >
                <Trash2 className="h-4 w-4" />
                Elimina Chiave
              </button>
            </div>
          </div>
        )}

        {vaultPayload && (
          <button
            type="button"
            onClick={() => void onToggleAutoUnlock(!autoUnlockOnDevice)}
            className="w-full flex items-center justify-between gap-2 rounded-xl bg-slate-950/60 px-3 py-2 text-left ring-1 ring-white/10"
          >
            <div>
              <span className="block text-xs font-semibold text-slate-200">
                Mantieni sbloccato automaticamente su questo dispositivo
              </span>
              <span className="block text-[10px] text-slate-400">
                Evita di reinserire il PIN a ogni refresh della pagina (usa chiave crittografica non estraibile).
              </span>
            </div>
            <span
              className={`shrink-0 rounded-full px-2.5 py-0.5 text-[10px] font-extrabold ${
                autoUnlockOnDevice
                  ? "bg-emerald-500 text-slate-950"
                  : "bg-slate-800 text-slate-400"
              }`}
            >
              {autoUnlockOnDevice ? "ON" : "OFF"}
            </span>
          </button>
        )}

        {(!vaultPayload || showEditVaultForm) && (
          <form onSubmit={handleSaveVault} className="space-y-2 pt-2 border-t border-white/10">
            <p className="text-[11px] font-semibold text-slate-300">
              {vaultPayload ? "Sostituisci chiave Gemini e PIN:" : "Configura la tua chiave API Gemini:"}
            </p>
            <input
              type="password"
              value={apiKeyInput}
              onChange={(e) => setApiKeyInput(e.target.value)}
              placeholder="Chiave API Gemini (AIza...)"
              autoComplete="off"
              className="w-full min-h-[44px] rounded-xl bg-slate-950 px-3 text-sm text-white ring-1 ring-white/15 focus:outline-none focus:ring-indigo-400"
            />
            <div className="flex flex-col sm:flex-row gap-2">
              <input
                type="password"
                value={pinInput}
                onChange={(e) => setPinInput(e.target.value)}
                placeholder="Scegli un PIN o Passphrase (min 4 caratteri)"
                autoComplete="new-password"
                className="flex-1 min-h-[44px] rounded-xl bg-slate-950 px-3 text-sm text-white ring-1 ring-white/15 focus:outline-none focus:ring-indigo-400"
              />
              <button
                type="submit"
                disabled={vaultBusy}
                className="min-h-[44px] rounded-xl bg-emerald-500 px-4 text-xs font-extrabold text-slate-950"
              >
                Cifra e Salva
              </button>
            </div>
          </form>
        )}

        {vaultMsg && (
          <p
            className={`rounded-xl px-3 py-2 text-xs ${
              vaultMsg.type === "ok"
                ? "bg-emerald-500/15 text-emerald-200"
                : "bg-rose-500/15 text-rose-200"
            }`}
          >
            {vaultMsg.text}
          </p>
        )}
      </section>

      {/* 2. Firebase Cloud & Google Auth */}
      <section className="rounded-2xl border border-white/10 bg-slate-900/80 p-4 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Cloud className="h-5 w-5 text-sky-400" />
            <div>
              <h2 className="text-sm font-bold text-white">Sincronizzazione Cloud Firebase</h2>
              <p className="text-[11px] text-slate-400">
                {firebaseConfigured
                  ? userEmail
                    ? `Connesso come ${userEmail} (${ownerAuthorized ? "Proprietario autorizzato" : "Non autorizzato"})`
                    : "Progetto Firebase collegato • Accedi con Google"
                  : "Modalità PWA Locale (IndexedDB attiva) • Firebase opzionale"}
              </p>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap gap-2">
          {firebaseConfigured && !userEmail && (
            <button
              type="button"
              onClick={onSignInGoogle}
              className="min-h-[44px] inline-flex items-center gap-2 rounded-xl bg-white px-4 text-xs font-bold text-slate-950"
            >
              <LogIn className="h-4 w-4" />
              Accedi con Google
            </button>
          )}
          {firebaseConfigured && userEmail && (
            <button
              type="button"
              onClick={onSignOut}
              className="min-h-[44px] inline-flex items-center gap-2 rounded-xl bg-slate-800 px-3.5 text-xs font-bold text-slate-200 ring-1 ring-white/10"
            >
              <LogOut className="h-4 w-4" />
              Disconnetti
            </button>
          )}
          <button
            type="button"
            onClick={() => setShowFbSetup(!showFbSetup)}
            className="min-h-[44px] rounded-xl bg-slate-800 px-3.5 text-xs font-semibold text-sky-300 ring-1 ring-sky-400/30"
          >
            {showFbSetup ? "Chiudi Config Firebase" : "Configura Firebase JSON"}
          </button>
          {firebaseConfigured && (
            <button
              type="button"
              onClick={onClearFirebaseConfig}
              className="min-h-[44px] rounded-xl bg-slate-800 px-3 text-xs font-semibold text-slate-400"
            >
              Reset Config
            </button>
          )}
        </div>

        {showFbSetup && (
          <form onSubmit={handleSaveFirebaseJson} className="space-y-2 pt-2 border-t border-white/10">
            <textarea
              rows={4}
              value={fbJsonText}
              onChange={(e) => setFbJsonText(e.target.value)}
              placeholder='Incolla il JSON firebaseConfig della Web App ({"apiKey":"...","authDomain":"...","projectId":"...","appId":"..."})'
              className="w-full rounded-xl bg-slate-950 p-2.5 text-xs font-mono text-slate-200 ring-1 ring-white/15"
            />
            <input
              type="email"
              value={fbOwnerEmail}
              onChange={(e) => setFbOwnerEmail(e.target.value)}
              placeholder="Email Google proprietario autorizzata (opzionale)"
              className="w-full min-h-[42px] rounded-xl bg-slate-950 px-3 text-xs text-white ring-1 ring-white/15"
            />
            <button
              type="submit"
              className="min-h-[42px] rounded-xl bg-sky-500 px-4 text-xs font-bold text-slate-950"
            >
              Salva Configurazione Firebase
            </button>
          </form>
        )}

        {fbMsg && <p className="text-xs text-sky-200">{fbMsg}</p>}
      </section>

      {/* 3. Live Space Counter + 30 Rules */}
      <section className="rounded-2xl border border-white/10 bg-slate-900/80 p-4 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Shield className="h-5 w-5 text-emerald-400" />
            <div>
              <h2 className="text-sm font-bold text-white">
                Motore Regole ({activeCount}/30 attive)
              </h2>
              {spaceEstimate && (
                <p className="text-xs text-emerald-300 font-semibold">
                  Combinazioni residue: ~{spaceEstimate.remainingCount.toLocaleString("it-IT")} su
                  622.614.630 ({spaceEstimate.eliminatedPct}% eliminate)
                </p>
              )}
            </div>
          </div>
          <button
            type="button"
            onClick={onResetDefaultRules}
            className="min-h-[38px] inline-flex items-center gap-1.5 rounded-xl bg-slate-800 px-3 text-xs font-bold text-slate-200 ring-1 ring-white/10"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Default Ultra-Rigoroso
          </button>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
          {(Object.keys(PROFILE_META) as Array<Exclude<ProfileId, "custom">>).map((pid) => (
            <button
              key={pid}
              type="button"
              onClick={() => onSelectProfile(pid)}
              className={`min-h-[44px] rounded-xl px-2.5 py-2 text-xs font-bold transition ${
                rulesConfig.profileId === pid
                  ? "bg-emerald-500/20 text-white ring-2 ring-emerald-400"
                  : "bg-slate-800 text-slate-300 ring-1 ring-white/10"
              }`}
            >
              {PROFILE_META[pid].label}
            </button>
          ))}
        </div>

        {(Object.keys(CATEGORY_LABELS) as RuleCategory[]).map((cat) => (
          <div key={cat} className="space-y-2">
            <h3 className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
              {CATEGORY_LABELS[cat]}
            </h3>
            <div className="space-y-1.5">
              {RULE_DEFINITIONS.filter((r) => r.category === cat).map((rule) => {
                const isOn = rulesConfig.enabled[rule.id];
                return (
                  <button
                    key={rule.id}
                    type="button"
                    onClick={() => onToggleRule(rule.id)}
                    className={`w-full flex items-center justify-between gap-3 rounded-xl px-3 py-2.5 text-left transition ${
                      isOn
                        ? "bg-slate-950/75 ring-1 ring-emerald-500/30"
                        : "bg-slate-950/35 opacity-60 ring-1 ring-white/5"
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="text-[11px] font-extrabold text-amber-300">{rule.id}</span>
                        <span className="text-xs font-bold text-slate-100 truncate">
                          {rule.name}
                        </span>
                        <span className="text-[10px] text-slate-500 shrink-0">
                          {rule.historicalCoverage}
                        </span>
                      </div>
                      <p className="text-[11px] text-slate-400 mt-0.5">{rule.shortDesc}</p>
                    </div>
                    <span
                      className={`shrink-0 rounded-full px-2.5 py-1 text-[10px] font-extrabold ${
                        isOn
                          ? "bg-emerald-500 text-slate-950"
                          : "bg-slate-800 text-slate-400"
                      }`}
                    >
                      {isOn ? "ON" : "OFF"}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        ))}
      </section>

      {/* 4. Install PWA Mobile Tip */}
      <section className="rounded-2xl border border-white/10 bg-slate-900/60 p-3.5 flex items-start gap-3">
        <Smartphone className="h-5 w-5 text-emerald-400 shrink-0 mt-0.5" />
        <div className="text-xs text-slate-300 space-y-1">
          <p className="font-bold text-white">Installa Tiche sul tuo Smartphone (PWA)</p>
          <p className="text-slate-400">
            Su <strong>Android (Chrome)</strong>: menu ⋮ → <em>Aggiungi a schermata Home</em>. Su{" "}
            <strong>iPhone (Safari)</strong>: icona Condividi → <em>Aggiungi alla schermata Home</em>.
          </p>
        </div>
      </section>
    </div>
  );
}
