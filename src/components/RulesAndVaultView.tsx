import { useState } from "react";
import {
  Bot,
  Cloud,
  ExternalLink,
  LogIn,
  LogOut,
  RefreshCw,
  RotateCcw,
  Shield,
  Smartphone,
} from "lucide-react";
import { PROFILE_META, RULE_DEFINITIONS } from "../engine/rules";
import type {
  CombinationSpaceEstimate,
  ProfileId,
  RuleCategory,
  RuleId,
  RulesConfig,
} from "../engine/types";
import { GITHUB_AGENT_ACTIONS_URL } from "../services/archiveRepository";
import type { FirebaseRuntimeConfig } from "../services/localDb";

interface RulesAndVaultViewProps {
  rulesConfig: RulesConfig;
  spaceEstimate: CombinationSpaceEstimate | null;
  onSelectProfile: (p: Exclude<ProfileId, "custom">) => void;
  onToggleRule: (id: RuleId) => void;
  onResetDefaultRules: () => void;
  latestDrawDisplay: string | null;
  totalDrawsCount: number;
  syncing: boolean;
  syncMessage: string | null;
  onSyncNow: () => Promise<void>;
  firebaseConfigured: boolean;
  userEmail: string | null;
  ownerAuthorized: boolean;
  cloudSyncStatus: "offline" | "connecting" | "synced" | "error";
  cloudError: string | null;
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
  latestDrawDisplay,
  totalDrawsCount,
  syncing,
  syncMessage,
  onSyncNow,
  firebaseConfigured,
  userEmail,
  ownerAuthorized,
  cloudSyncStatus,
  cloudError,
  onSignInGoogle,
  onSignOut,
  onSaveFirebaseConfig,
  onClearFirebaseConfig,
}: RulesAndVaultViewProps) {
  const [fbJsonText, setFbJsonText] = useState("");
  const [fbOwnerEmail, setFbOwnerEmail] = useState("");
  const [fbMsg, setFbMsg] = useState<string | null>(null);
  const [showFbSetup, setShowFbSetup] = useState(false);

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
      {/* 1. Autonomous Draw Sync Agent */}
      <section className="rounded-2xl border border-emerald-400/30 bg-slate-900/85 p-4 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Bot className="h-5 w-5 text-emerald-400" />
            <div>
              <h2 className="text-sm font-bold text-white">Agente Automatico Estrazioni</h2>
              <p className="text-[11px] text-slate-400">
                Sincronizzazione autonoma 24/7 senza chiavi API né limiti di quota
              </p>
            </div>
          </div>
          <span className="rounded-full bg-emerald-500/20 px-2.5 py-0.5 text-[11px] font-bold text-emerald-300 ring-1 ring-emerald-400/40">
            Attivo
          </span>
        </div>

        <div className="rounded-xl bg-slate-950/70 px-3 py-2.5 text-xs text-slate-300 space-y-1">
          <p>
            Ultimo concorso in archivio:{" "}
            <strong className="text-white">{latestDrawDisplay ?? "N/D"}</strong> (
            {totalDrawsCount.toLocaleString("it-IT")} estrazioni totali).
          </p>
          <p className="text-[11px] text-slate-400">
            L'agente GitHub controlla automaticamente <code className="text-slate-300">superenalotto.net</code> e{" "}
            <code className="text-slate-300">superenalotto.com</code> dopo ogni concorso (Mar/Gio/Ven/Sab + recupero mattutino), e Tiche si sincronizza automaticamente all'apertura.
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            disabled={syncing}
            onClick={() => void onSyncNow()}
            className="min-h-[42px] inline-flex items-center gap-2 rounded-xl bg-emerald-500 px-3.5 text-xs font-extrabold text-slate-950 disabled:opacity-60"
          >
            <RefreshCw className={`h-4 w-4 ${syncing ? "animate-spin" : ""}`} />
            {syncing ? "Verifica in corso..." : "Verifica Nuove Estrazioni Ora"}
          </button>

          <a
            href={GITHUB_AGENT_ACTIONS_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="min-h-[42px] inline-flex items-center gap-1.5 rounded-xl bg-slate-800 px-3.5 text-xs font-bold text-slate-200 ring-1 ring-white/10"
          >
            <ExternalLink className="h-4 w-4 text-sky-400" />
            Stato Agente GitHub
          </a>
        </div>

        {syncMessage && (
          <p className="rounded-xl bg-slate-950/80 px-3 py-2 text-xs text-sky-200">
            {syncMessage}
          </p>
        )}
      </section>

      {/* 2. Firebase Cloud & Google Auth */}
      <section className="rounded-2xl border border-white/10 bg-slate-900/80 p-4 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Cloud className="h-5 w-5 text-sky-400" />
            <div>
              <h2 className="text-sm font-bold text-white">Sincronizzazione Cloud Firebase (PC ↔ Smartphone)</h2>
              <p className="text-[11px] text-slate-400">
                {firebaseConfigured
                  ? userEmail
                    ? cloudSyncStatus === "synced"
                      ? `Sincronizzazione real-time attiva come ${userEmail}`
                      : cloudSyncStatus === "connecting"
                        ? `Connessione in corso come ${userEmail}...`
                        : `Connesso come ${userEmail} (${ownerAuthorized ? "Autorizzato" : "Non autorizzato"})`
                    : "Accedi con lo stesso account Google su PC e Smartphone per sincronizzare giocate e regole in tempo reale"
                  : "Modalità PWA Locale (IndexedDB attiva) • Firebase opzionale"}
              </p>
            </div>
          </div>
          {cloudSyncStatus === "synced" && (
            <span className="rounded-full bg-emerald-500/20 px-2.5 py-0.5 text-[11px] font-bold text-emerald-300 ring-1 ring-emerald-400/40 shrink-0">
              Live
            </span>
          )}
        </div>

        {cloudError && (
          <p className="rounded-xl bg-rose-500/15 border border-rose-500/35 px-3 py-2 text-xs text-rose-200">
            {cloudError}
          </p>
        )}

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
                Motore Regole ({activeCount}/{RULE_DEFINITIONS.length} attive)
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
            <strong>iPhone (Safari)</strong>: icona Condividi → <em>Aggiungi a schermata Home</em>.
          </p>
        </div>
      </section>
    </div>
  );
}
