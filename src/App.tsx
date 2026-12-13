import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  BookmarkCheck,
  Cloud,
  CloudOff,
  Database,
  RefreshCw,
  SlidersHorizontal,
  Wand2,
} from "lucide-react";
import { generateSestine } from "./engine/generator";
import { buildHistoricalIndex } from "./engine/historicalIndex";
import {
  createProfileConfig,
  estimateRemainingCombinations,
  normalizeRulesConfig,
} from "./engine/rules";
import type {
  CombinationSpaceEstimate,
  CoverageMode,
  DrawRecord,
  GenerationResult,
  GenerationStrategy,
  ProfileId,
  RuleId,
  RulesConfig,
  SavedPlayBatch,
} from "./engine/types";
import {
  checkIsSyncRecommended,
  fetchRemoteGitHubArchiveDraws,
  loadInitialArchive,
  mergeDrawLists,
} from "./services/archiveRepository";
import {
  deletePlayFromCloud,
  ensureOwnerAccess,
  formatFirebaseAuthError,
  initFirebaseClient,
  loadDrawsDeltaFromCloud,
  loadPlaysFromCloud,
  saveDrawsToCloud,
  savePlayToCloud,
  saveRulesToCloud,
  signInOwnerWithGoogle,
  signOutOwner,
  subscribeAuthState,
  subscribeDrawsDeltaFromCloud,
  subscribePlaysFromCloud,
  subscribeRulesFromCloud,
} from "./services/firebase";
import {
  clearFirebaseConfig,
  deleteLocalPlay,
  getLocalPlays,
  getLocalRulesConfig,
  getSavedFirebaseConfig,
  replaceLocalPlays,
  saveFirebaseConfig,
  saveLocalDrawsDelta,
  saveLocalPlay,
  saveLocalRulesConfig,
  type FirebaseRuntimeConfig,
} from "./services/localDb";
import { GeneraView } from "./components/GeneraView";
import { PlaysHistoryView } from "./components/PlaysHistoryView";
import { RulesAndVaultView } from "./components/RulesAndVaultView";
import { StatsArchiveView } from "./components/StatsArchiveView";

type ActiveTab = "genera" | "giocate" | "archivio" | "regole";

export function App() {
  const [activeTab, setActiveTab] = useState<ActiveTab>("genera");
  const [draws, setDraws] = useState<DrawRecord[]>([]);
  const [loadingArchive, setLoadingArchive] = useState(true);

  const [rulesConfig, setRulesConfig] = useState<RulesConfig>(() =>
    createProfileConfig("ultra_rigorous")
  );
  const [spaceEstimate, setSpaceEstimate] = useState<CombinationSpaceEstimate | null>(null);

  const [count, setCount] = useState(4);
  const [strategy, setStrategy] = useState<GenerationStrategy>("smart");
  const [coverageMode, setCoverageMode] = useState<CoverageMode>("disjoint");
  const [includeSuperStar, setIncludeSuperStar] = useState(true);
  const [generationResult, setGenerationResult] = useState<GenerationResult | null>(null);
  const [generationError, setGenerationError] = useState<string | null>(null);
  const [savedFeedback, setSavedFeedback] = useState(false);

  const [plays, setPlays] = useState<SavedPlayBatch[]>([]);

  // Sync status
  const [syncing, setSyncing] = useState(false);
  const [syncMessage, setSyncMessage] = useState<string | null>(null);
  const autoSyncedRef = useRef(false);
  const lastRemoteCheckRef = useRef(0);
  const latestDrawIsoRef = useRef("2026-12-11");

  // Firebase Auth & Cloud real-time status
  const [firebaseConfigured, setFirebaseConfigured] = useState(false);
  const [userUid, setUserUid] = useState<string | null>(null);
  const [userEmail, setUserEmail] = useState<string | null>(null);
  const [ownerAuthorized, setOwnerAuthorized] = useState(false);
  const [cloudSyncStatus, setCloudSyncStatus] = useState<
    "offline" | "connecting" | "synced" | "error"
  >("offline");
  const [cloudError, setCloudError] = useState<string | null>(null);

  const index = useMemo(() => buildHistoricalIndex(draws), [draws]);
  const syncRecommended = useMemo(
    () => checkIsSyncRecommended(index.latestDraw?.dateIso ?? null),
    [index.latestDraw?.dateIso]
  );

  useEffect(() => {
    if (index.latestDraw?.dateIso) {
      latestDrawIsoRef.current = index.latestDraw.dateIso;
    }
  }, [index.latestDraw?.dateIso]);

  const syncRemoteDrawsQuietly = useCallback(async (afterDateIso: string, showIfUpdated: boolean) => {
    const now = Date.now();
    if (now - lastRemoteCheckRef.current < 30_000) return;
    lastRemoteCheckRef.current = now;
    const remoteDraws = await fetchRemoteGitHubArchiveDraws(afterDateIso);
    if (remoteDraws.length === 0) return;
    await saveLocalDrawsDelta(remoteDraws);
    setDraws((prev) => mergeDrawLists(prev, remoteDraws));
    if (showIfUpdated) {
      setSyncMessage(
        `Aggiornamento automatico: acquisite ${remoteDraws.length} nuove estrazioni (fino al ${remoteDraws[0].dateDisplay}).`
      );
    }
  }, []);

  // Bootstrap local archive, rules, plays, Firebase client, and real-time Firestore listeners
  useEffect(() => {
    let active = true;
    let unsubAuth: (() => void) | null = null;
    let cloudUnsubs: Array<() => void> = [];

    const cleanupCloudListeners = () => {
      for (const fn of cloudUnsubs) fn();
      cloudUnsubs = [];
    };

    (async () => {
      const [savedRules, localPlays, savedFb] = await Promise.all([
        getLocalRulesConfig(),
        getLocalPlays(),
        getSavedFirebaseConfig(),
      ]);

      if (!active) return;
      if (savedRules) setRulesConfig(normalizeRulesConfig(savedRules));
      setPlays(localPlays);

      const fbCtx = initFirebaseClient(savedFb);
      setFirebaseConfigured(fbCtx.configured);

      const initialArchive = await loadInitialArchive();
      if (!active) return;
      setDraws(initialArchive.draws);
      setLoadingArchive(false);

      const latestLocalIso = initialArchive.draws[0]?.dateIso ?? "2026-12-11";
      latestDrawIsoRef.current = latestLocalIso;
      if (!autoSyncedRef.current) {
        autoSyncedRef.current = true;
        void syncRemoteDrawsQuietly(latestLocalIso, true);
      }

      if (fbCtx.configured) {
        unsubAuth = subscribeAuthState(async (user) => {
          cleanupCloudListeners();
          if (!active) return;

          if (!user) {
            setUserUid(null);
            setUserEmail(null);
            setOwnerAuthorized(false);
            setCloudSyncStatus("offline");
            setCloudError(null);
            return;
          }

          setUserUid(user.uid);
          setUserEmail(user.email ?? null);
          setCloudSyncStatus("connecting");
          setCloudError(null);

          try {
            const access = await ensureOwnerAccess(user);
            if (!active) return;
            setOwnerAuthorized(access.authorized);
            if (!access.authorized) {
              setCloudSyncStatus("error");
              setCloudError(
                `Account ${user.email ?? ""} non autorizzato. Accedi con l'account Google proprietario.`
              );
              return;
            }

            // One-time migration of pre-login local plays only if cloud is empty
            const currentLocalPlays = await getLocalPlays();
            const existingCloudPlays = await loadPlaysFromCloud(user.uid);
            if (!active) return;
            if (existingCloudPlays.length === 0 && currentLocalPlays.length > 0) {
              for (const localPlay of currentLocalPlays) {
                await savePlayToCloud(user.uid, localPlay);
              }
            }

            const deltaAnchor = initialArchive.snapshotLatestDateIso ?? "2026-12-11";

            const unsubPlays = subscribePlaysFromCloud(
              user.uid,
              (cloudPlays) => {
                if (!active) return;
                setPlays(cloudPlays);
                void replaceLocalPlays(cloudPlays);
                setCloudSyncStatus("synced");
              },
              (err) => {
                if (!active) return;
                setCloudSyncStatus("error");
                setCloudError(formatFirebaseAuthError(err));
              }
            );

            const unsubRules = subscribeRulesFromCloud(
              user.uid,
              (cloudRules) => {
                if (!active || !cloudRules) return;
                const normalized = normalizeRulesConfig(cloudRules);
                setRulesConfig(normalized);
                void saveLocalRulesConfig(normalized);
              },
              (err) => {
                if (!active) return;
                setCloudError(formatFirebaseAuthError(err));
              }
            );

            const unsubDraws = subscribeDrawsDeltaFromCloud(
              deltaAnchor,
              (deltaDraws) => {
                if (!active || deltaDraws.length === 0) return;
                void saveLocalDrawsDelta(deltaDraws);
                setDraws((prev) => mergeDrawLists(prev, deltaDraws));
              },
              (err) => {
                if (!active) return;
                setCloudError(formatFirebaseAuthError(err));
              }
            );

            cloudUnsubs = [unsubPlays, unsubRules, unsubDraws];
            setCloudSyncStatus("synced");
          } catch (err) {
            if (!active) return;
            setOwnerAuthorized(false);
            setCloudSyncStatus("error");
            setCloudError(formatFirebaseAuthError(err));
          }
        });
      }
    })();

    const onVisibility = () => {
      if (document.visibilityState === "visible") {
        void syncRemoteDrawsQuietly(latestDrawIsoRef.current, true);
      }
    };
    document.addEventListener("visibilitychange", onVisibility);

    return () => {
      active = false;
      cleanupCloudListeners();
      if (unsubAuth) unsubAuth();
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [syncRemoteDrawsQuietly]);

  // Recalculate combination space estimate asynchronously when index or rules change
  useEffect(() => {
    if (index.totalDraws === 0) return;
    const handle = setTimeout(() => {
      const est = estimateRemainingCombinations(index, rulesConfig, 12_000);
      setSpaceEstimate(est);
    }, 30);
    return () => clearTimeout(handle);
  }, [index, rulesConfig]);

  const handleSyncDrawsNow = useCallback(async () => {
    if (syncing) return;
    const latestIso = index.latestDraw?.dateIso ?? "2026-12-11";
    setSyncing(true);
    setSyncMessage("Sincronizzazione con l'Agente Autonomo e Cloud in corso...");
    try {
      const updates: DrawRecord[] = [];
      const remoteGitHubDraws = await fetchRemoteGitHubArchiveDraws(latestIso);
      if (remoteGitHubDraws.length > 0) {
        updates.push(...remoteGitHubDraws);
      }
      if (ownerAuthorized) {
        const cloudDraws = await loadDrawsDeltaFromCloud(latestIso);
        if (cloudDraws.length > 0) {
          updates.push(...cloudDraws);
        }
      }

      const merged = mergeDrawLists(updates);
      if (merged.length > 0) {
        await saveLocalDrawsDelta(merged);
        if (ownerAuthorized) {
          await saveDrawsToCloud(merged);
        }
        setDraws((prev) => mergeDrawLists(prev, merged));
        setSyncMessage(
          `Archivio aggiornato con ${merged.length} nuove estrazioni (fino al ${merged[0].dateDisplay})!`
        );
      } else {
        setSyncMessage(
          `Archivio già aggiornato all'ultimo concorso pubblicato (${index.latestDraw?.dateDisplay ?? latestIso}).`
        );
      }
    } catch (err) {
      setSyncMessage(
        err instanceof Error ? err.message : "Errore durante l'aggiornamento dell'archivio."
      );
    } finally {
      setSyncing(false);
    }
  }, [syncing, index.latestDraw, ownerAuthorized]);

  const handleAddManualDraw = async (draw: DrawRecord) => {
    await saveLocalDrawsDelta([draw]);
    if (ownerAuthorized) {
      await saveDrawsToCloud([draw]);
    }
    setDraws((prev) => mergeDrawLists(prev, [draw]));
  };

  const persistRules = async (next: RulesConfig) => {
    setRulesConfig(next);
    await saveLocalRulesConfig(next);
    if (ownerAuthorized && userUid) {
      try {
        await saveRulesToCloud(userUid, next);
      } catch (err) {
        setCloudError(formatFirebaseAuthError(err));
      }
    }
  };

  const handleSelectProfile = (pid: Exclude<ProfileId, "custom">) => {
    void persistRules(createProfileConfig(pid));
  };

  const handleToggleRule = (id: RuleId) => {
    const next: RulesConfig = {
      ...rulesConfig,
      profileId: "custom",
      enabled: {
        ...rulesConfig.enabled,
        [id]: !rulesConfig.enabled[id],
      },
    };
    void persistRules(next);
  };

  const handleGenerate = () => {
    setGenerationError(null);
    setSavedFeedback(false);
    try {
      const res = generateSestine(index, {
        count,
        strategy,
        coverageMode,
        includeSuperStar,
        rules: rulesConfig,
      });
      setGenerationResult(res);
    } catch (err) {
      setGenerationError(
        err instanceof Error ? err.message : "Errore durante la generazione."
      );
    }
  };

  const handleSavePlay = async () => {
    if (!generationResult || savedFeedback) return;
    const batch: SavedPlayBatch = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      createdAt: new Date().toISOString(),
      profileId: generationResult.profileId,
      strategy: generationResult.strategy,
      coverageMode: generationResult.coverageMode,
      includeSuperStar: generationResult.includeSuperStar,
      lines: generationResult.lines.map((l) => ({
        numbers: l.numbers,
        superStar: l.superStar,
      })),
    };
    await saveLocalPlay(batch);
    setPlays((prev) => [batch, ...prev]);
    setSavedFeedback(true);
    if (ownerAuthorized && userUid) {
      try {
        await savePlayToCloud(userUid, batch);
      } catch (err) {
        setCloudError(formatFirebaseAuthError(err));
      }
    }
  };

  const handleDeletePlay = async (id: string) => {
    await deleteLocalPlay(id);
    setPlays((prev) => prev.filter((p) => p.id !== id));
    if (ownerAuthorized && userUid) {
      try {
        await deletePlayFromCloud(userUid, id);
      } catch (err) {
        setCloudError(formatFirebaseAuthError(err));
      }
    }
  };

  const handleSignInGoogle = async () => {
    setCloudError(null);
    try {
      await signInOwnerWithGoogle();
    } catch (err) {
      setCloudSyncStatus("error");
      setCloudError(formatFirebaseAuthError(err));
    }
  };

  const handleSaveFirebaseConfig = async (cfg: FirebaseRuntimeConfig) => {
    await saveFirebaseConfig(cfg);
    const ctx = initFirebaseClient(cfg);
    setFirebaseConfigured(ctx.configured);
  };

  const handleClearFirebaseConfig = async () => {
    await signOutOwner();
    await clearFirebaseConfig();
    const ctx = initFirebaseClient(null);
    setFirebaseConfigured(ctx.configured);
    setUserUid(null);
    setUserEmail(null);
    setOwnerAuthorized(false);
    setCloudSyncStatus("offline");
    setCloudError(null);
  };

  return (
    <div className="min-h-screen bg-[#090d16] text-slate-100 flex flex-col">
      {/* Compact Sticky Mobile Header */}
      <header className="sticky top-0 z-30 border-b border-white/10 bg-[#090d16]/90 backdrop-blur-md pt-safe">
        <div className="mx-auto max-w-5xl px-4 py-2.5 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <div className="h-9 w-9 rounded-xl bg-gradient-to-br from-emerald-400 to-teal-600 flex items-center justify-center font-black text-slate-950 text-lg shadow">
              T
            </div>
            <div>
              <h1 className="text-base font-extrabold tracking-tight text-white leading-none">
                Tiche
              </h1>
              <p className="text-[11px] text-slate-400 mt-0.5">
                {loadingArchive
                  ? "Caricamento archivio..."
                  : `${index.totalDraws.toLocaleString("it-IT")} concorsi • ${
                      index.latestDraw?.dateDisplay ?? "N/D"
                    }`}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5">
            {firebaseConfigured && (
              <button
                type="button"
                onClick={() => setActiveTab("regole")}
                title={
                  cloudSyncStatus === "synced"
                    ? `Cloud sincronizzato (${userEmail ?? ""})`
                    : "Accedi con Google per sincronizzare PC e Smartphone"
                }
                className={`min-h-[36px] inline-flex items-center gap-1 rounded-full px-2.5 text-[11px] font-bold ring-1 ${
                  cloudSyncStatus === "synced"
                    ? "bg-sky-500/15 text-sky-300 ring-sky-400/40"
                    : cloudSyncStatus === "error"
                      ? "bg-rose-500/15 text-rose-300 ring-rose-400/40"
                      : "bg-slate-800 text-amber-200 ring-amber-400/30"
                }`}
              >
                {cloudSyncStatus === "synced" ? (
                  <Cloud className="h-3.5 w-3.5" />
                ) : (
                  <CloudOff className="h-3.5 w-3.5" />
                )}
                <span>
                  {cloudSyncStatus === "synced"
                    ? "Cloud OK"
                    : cloudSyncStatus === "connecting"
                      ? "Sync..."
                      : "Accedi"}
                </span>
              </button>
            )}

            <button
              type="button"
              onClick={handleSyncDrawsNow}
              disabled={syncing}
              title="Aggiorna estrazioni archivio"
              className={`min-h-[36px] inline-flex items-center gap-1.5 rounded-full px-3 text-[11px] font-bold ${
                syncRecommended
                  ? "bg-amber-400 text-slate-950"
                  : "bg-emerald-500/15 text-emerald-300 ring-1 ring-emerald-500/30"
              }`}
            >
              <RefreshCw className={`h-3.5 w-3.5 ${syncing ? "animate-spin" : ""}`} />
              <span>{syncing ? "Sync..." : "Aggiorna"}</span>
            </button>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 mx-auto w-full max-w-5xl px-3 sm:px-4 pt-4 pb-24">
        {syncMessage && activeTab === "genera" && (
          <div className="mb-3 rounded-xl border border-sky-400/30 bg-sky-950/40 px-3 py-2 text-xs text-sky-200 flex items-center justify-between gap-2">
            <span>{syncMessage}</span>
            <button
              type="button"
              onClick={() => setSyncMessage(null)}
              className="text-[11px] font-bold text-sky-300 underline shrink-0"
            >
              Chiudi
            </button>
          </div>
        )}

        {activeTab === "genera" && (
          <GeneraView
            count={count}
            onChangeCount={setCount}
            strategy={strategy}
            onChangeStrategy={setStrategy}
            coverageMode={coverageMode}
            onChangeCoverageMode={setCoverageMode}
            includeSuperStar={includeSuperStar}
            onToggleSuperStar={setIncludeSuperStar}
            activeProfile={rulesConfig.profileId}
            onSelectProfile={handleSelectProfile}
            spaceEstimate={spaceEstimate}
            result={generationResult}
            onGenerate={handleGenerate}
            onSavePlay={handleSavePlay}
            savedFeedback={savedFeedback}
            errorMessage={generationError}
          />
        )}

        {activeTab === "giocate" && (
          <PlaysHistoryView
            plays={plays}
            draws={index.draws}
            onDeletePlay={handleDeletePlay}
          />
        )}

        {activeTab === "archivio" && (
          <StatsArchiveView
            index={index}
            rulesConfig={rulesConfig}
            defaultStrategy={strategy}
            defaultCoverageMode={coverageMode}
            syncRecommended={syncRecommended}
            syncing={syncing}
            syncMessage={syncMessage}
            onSyncNow={handleSyncDrawsNow}
            onAddManualDraw={handleAddManualDraw}
          />
        )}

        {activeTab === "regole" && (
          <RulesAndVaultView
            rulesConfig={rulesConfig}
            spaceEstimate={spaceEstimate}
            onSelectProfile={handleSelectProfile}
            onToggleRule={handleToggleRule}
            onResetDefaultRules={() => handleSelectProfile("ultra_rigorous")}
            latestDrawDisplay={index.latestDraw?.dateDisplay ?? null}
            totalDrawsCount={index.totalDraws}
            syncing={syncing}
            syncMessage={syncMessage}
            onSyncNow={handleSyncDrawsNow}
            firebaseConfigured={firebaseConfigured}
            userEmail={userEmail}
            ownerAuthorized={ownerAuthorized}
            cloudSyncStatus={cloudSyncStatus}
            cloudError={cloudError}
            onSignInGoogle={handleSignInGoogle}
            onSignOut={signOutOwner}
            onSaveFirebaseConfig={handleSaveFirebaseConfig}
            onClearFirebaseConfig={handleClearFirebaseConfig}
          />
        )}
      </main>

      {/* Bottom Mobile Navigation Bar */}
      <nav
        aria-label="Navigazione principale"
        className="fixed bottom-0 inset-x-0 z-30 border-t border-white/10 bg-[#0b101d]/95 backdrop-blur-lg pb-safe"
      >
        <div className="mx-auto max-w-5xl grid grid-cols-4 gap-1 px-2 pt-1.5">
          {(
            [
              { id: "genera", label: "Genera", icon: Wand2 },
              { id: "giocate", label: "Giocate", icon: BookmarkCheck },
              { id: "archivio", label: "Archivio", icon: Database },
              { id: "regole", label: "Regole", icon: SlidersHorizontal },
            ] as const
          ).map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`min-h-[50px] flex flex-col items-center justify-center gap-0.5 rounded-xl px-1 py-1 transition ${
                  active
                    ? "text-emerald-300 bg-emerald-500/10"
                    : "text-slate-400 hover:text-slate-200"
                }`}
              >
                <Icon className="h-5 w-5" />
                <span className="text-[11px] font-bold">{item.label}</span>
              </button>
            );
          })}
        </div>
      </nav>
    </div>
  );
}

export default App;
