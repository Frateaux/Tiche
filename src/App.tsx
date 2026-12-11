import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  BookmarkCheck,
  Database,
  KeyRound,
  RefreshCw,
  SlidersHorizontal,
  Sparkles,
  Wand2,
} from "lucide-react";
import {
  decryptApiKey,
  encryptApiKey,
  type EncryptedVaultPayload,
} from "./crypto/apiKeyVault";
import {
  clearDeviceRememberedKey,
  isAutoUnlockEnabled,
  loadDeviceRememberedKey,
  saveDeviceRememberedKey,
  setAutoUnlockEnabled,
} from "./crypto/deviceAutoUnlock";
import { generateSestine } from "./engine/generator";
import { buildHistoricalIndex } from "./engine/historicalIndex";
import {
  createProfileConfig,
  estimateRemainingCombinations,
} from "./engine/rules";
import type {
  CombinationSpaceEstimate,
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
  ensureOwnerAccess,
  initFirebaseClient,
  loadDrawsDeltaFromCloud,
  loadPlaysFromCloud,
  loadRulesFromCloud,
  loadVaultFromCloud,
  saveDrawsToCloud,
  savePlayToCloud,
  saveRulesToCloud,
  saveVaultToCloud,
  deletePlayFromCloud,
  deleteVaultFromCloud,
  signInOwnerWithGoogle,
  signOutOwner,
  subscribeAuthState,
} from "./services/firebase";
import {
  generateAiStatisticalNote,
  syncMissingDrawsWithGemini,
} from "./services/geminiSyncService";
import {
  clearFirebaseConfig,
  deleteLocalPlay,
  deleteLocalVault,
  getLocalPlays,
  getLocalRulesConfig,
  getLocalVault,
  getSavedFirebaseConfig,
  saveFirebaseConfig,
  saveLocalDrawsDelta,
  saveLocalPlay,
  saveLocalRulesConfig,
  saveLocalVault,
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
  const [strategy, setStrategy] = useState<GenerationStrategy>("uniform");
  const [includeSuperStar, setIncludeSuperStar] = useState(true);
  const [generationResult, setGenerationResult] = useState<GenerationResult | null>(null);
  const [generationError, setGenerationError] = useState<string | null>(null);
  const [savedFeedback, setSavedFeedback] = useState(false);

  const [plays, setPlays] = useState<SavedPlayBatch[]>([]);

  // Encrypted Vault & RAM-only key
  const [vaultPayload, setVaultPayload] = useState<EncryptedVaultPayload | null>(null);
  const [geminiKeyInRam, setGeminiKeyInRam] = useState<string | null>(null);
  const [autoUnlockOnDevice, setAutoUnlockOnDevice] = useState<boolean>(() =>
    isAutoUnlockEnabled()
  );
  const [aiNote, setAiNote] = useState<string | null>(null);
  const [aiLoading, setAiLoading] = useState(false);

  // Sync status
  const [syncing, setSyncing] = useState(false);
  const [syncMessage, setSyncMessage] = useState<string | null>(null);
  const autoSyncedRef = useRef(false);

  // Firebase Auth & Cloud status
  const [firebaseConfigured, setFirebaseConfigured] = useState(false);
  const [userUid, setUserUid] = useState<string | null>(null);
  const [userEmail, setUserEmail] = useState<string | null>(null);
  const [ownerAuthorized, setOwnerAuthorized] = useState(false);

  const index = useMemo(() => buildHistoricalIndex(draws), [draws]);
  const syncRecommended = useMemo(
    () => checkIsSyncRecommended(index.latestDraw?.dateIso ?? null),
    [index.latestDraw?.dateIso]
  );

  // Bootstrap local archive, rules, plays, vault, and Firebase client
  useEffect(() => {
    let active = true;
    let unsubAuth: (() => void) | null = null;

    (async () => {
      const [savedRules, localPlays, localVault, savedFb, rememberedKey] = await Promise.all([
        getLocalRulesConfig(),
        getLocalPlays(),
        getLocalVault(),
        getSavedFirebaseConfig(),
        loadDeviceRememberedKey(),
      ]);

      if (!active) return;
      if (savedRules) setRulesConfig(savedRules);
      setPlays(localPlays);
      if (localVault) setVaultPayload(localVault);
      if (rememberedKey) setGeminiKeyInRam(rememberedKey);

      const fbCtx = initFirebaseClient(savedFb);
      setFirebaseConfigured(fbCtx.configured);

      const initialArchive = await loadInitialArchive();
      if (!active) return;
      setDraws(initialArchive.draws);
      setLoadingArchive(false);

      if (fbCtx.configured) {
        unsubAuth = subscribeAuthState(async (user) => {
          if (!active) return;
          if (!user) {
            setUserUid(null);
            setUserEmail(null);
            setOwnerAuthorized(false);
            return;
          }

          setUserUid(user.uid);
          setUserEmail(user.email ?? null);
          try {
            const access = await ensureOwnerAccess(user);
            if (!active) return;
            setOwnerAuthorized(access.authorized);
            if (access.authorized) {
              const latestLocalVault = localVault ?? (await getLocalVault());
              const [cloudVault, cloudPlays, cloudRules, delta] = await Promise.all([
                loadVaultFromCloud(user.uid),
                loadPlaysFromCloud(user.uid),
                loadRulesFromCloud(user.uid),
                initialArchive.snapshotLatestDateIso
                  ? loadDrawsDeltaFromCloud(initialArchive.snapshotLatestDateIso)
                  : Promise.resolve([]),
              ]);
              if (!active) return;

              // Sync bidirezionale del Vault cifrato
              if (
                cloudVault &&
                (!latestLocalVault || cloudVault.updatedAt >= latestLocalVault.updatedAt)
              ) {
                setVaultPayload(cloudVault);
                await saveLocalVault(cloudVault);
              } else if (
                latestLocalVault &&
                (!cloudVault || latestLocalVault.updatedAt > cloudVault.updatedAt)
              ) {
                await saveVaultToCloud(user.uid, latestLocalVault);
              }

              // Sync bidirezionale delle giocate salvate
              const cloudIds = new Set(cloudPlays.map((p) => p.id));
              for (const localPlay of localPlays) {
                if (!cloudIds.has(localPlay.id)) {
                  await savePlayToCloud(user.uid, localPlay);
                }
              }
              if (cloudPlays.length > 0) {
                const byId = new Map<string, SavedPlayBatch>();
                for (const p of localPlays) byId.set(p.id, p);
                for (const p of cloudPlays) byId.set(p.id, p);
                setPlays(
                  Array.from(byId.values()).sort((a, b) => b.createdAt.localeCompare(a.createdAt))
                );
              }

              if (cloudRules) {
                setRulesConfig(cloudRules);
                await saveLocalRulesConfig(cloudRules);
              }
              if (delta.length > 0) {
                await saveLocalDrawsDelta(delta);
                setDraws((prev) => mergeDrawLists(prev, delta));
              }
            }
          } catch {
            if (active) setOwnerAuthorized(false);
          }
        });
      }
    })();

    return () => {
      active = false;
      if (unsubAuth) unsubAuth();
    };
  }, []);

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
    let latestIso = index.latestDraw?.dateIso ?? "2026-12-05";
    setSyncing(true);
    setSyncMessage("Controllo nuove estrazioni su archivio GitHub/Cloud...");
    try {
      const freeUpdates: DrawRecord[] = [];

      const remoteGitHubDraws = await fetchRemoteGitHubArchiveDraws(latestIso);
      if (remoteGitHubDraws.length > 0) {
        freeUpdates.push(...remoteGitHubDraws);
      }

      if (ownerAuthorized) {
        const cloudDraws = await loadDrawsDeltaFromCloud(latestIso);
        if (cloudDraws.length > 0) {
          freeUpdates.push(...cloudDraws);
        }
      }

      const mergedFree = mergeDrawLists(freeUpdates);
      if (mergedFree.length > 0) {
        await saveLocalDrawsDelta(mergedFree);
        if (ownerAuthorized) {
          await saveDrawsToCloud(mergedFree);
        }
        setDraws((prev) => mergeDrawLists(prev, mergedFree));
        latestIso = mergedFree[0].dateIso;
      }

      const stillNeedsSync = checkIsSyncRecommended(latestIso);
      if (stillNeedsSync && geminiKeyInRam) {
        setSyncMessage("Ricerca ultimi concorsi ufficiali tramite Gemini Search Grounding...");
        const { draws: foundDraws, groundingSources } = await syncMissingDrawsWithGemini(
          latestIso,
          geminiKeyInRam
        );
        if (foundDraws.length > 0) {
          await saveLocalDrawsDelta(foundDraws);
          if (ownerAuthorized) {
            await saveDrawsToCloud(foundDraws);
          }
          setDraws((prev) => mergeDrawLists(prev, foundDraws));
          setSyncMessage(
            `Aggiunte ${foundDraws.length} nuove estrazioni!${
              groundingSources.length > 0 ? ` Fonti verificate: ${groundingSources.length}.` : ""
            }`
          );
          return;
        }
      }

      if (mergedFree.length > 0) {
        setSyncMessage(
          `Archivio aggiornato gratuitamente con ${mergedFree.length} nuove estrazioni (fino al ${mergedFree[0].dateDisplay})!`
        );
      } else if (stillNeedsSync && !geminiKeyInRam) {
        setSyncMessage(
          `Nessuna nuova estrazione ancora sul feed gratuito. Puoi inserire manualmente l'estrazione nella scheda Archivio o sbloccare il Vault AI.`
        );
      } else {
        setSyncMessage(
          `Archivio già aggiornato all'ultimo concorso (${index.latestDraw?.dateDisplay ?? latestIso}).`
        );
      }
    } catch (err) {
      setSyncMessage(
        err instanceof Error ? err.message : "Errore durante l'aggiornamento dell'archivio."
      );
    } finally {
      setSyncing(false);
    }
  }, [geminiKeyInRam, syncing, index.latestDraw, ownerAuthorized]);

  const handleAddManualDraw = async (draw: DrawRecord) => {
    await saveLocalDrawsDelta([draw]);
    if (ownerAuthorized) {
      await saveDrawsToCloud([draw]);
    }
    setDraws((prev) => mergeDrawLists(prev, [draw]));
  };

  // Automatic check once per session when vault is unlocked and a newer draw is expected
  useEffect(() => {
    if (geminiKeyInRam && syncRecommended && !autoSyncedRef.current && !loadingArchive) {
      autoSyncedRef.current = true;
      void handleSyncDrawsNow();
    }
  }, [geminiKeyInRam, syncRecommended, loadingArchive, handleSyncDrawsNow]);

  const persistRules = async (next: RulesConfig) => {
    setRulesConfig(next);
    await saveLocalRulesConfig(next);
    if (ownerAuthorized && userUid) {
      await saveRulesToCloud(userUid, next);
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
    setAiNote(null);
    try {
      const res = generateSestine(index, {
        count,
        strategy,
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
      includeSuperStar: generationResult.includeSuperStar,
      lines: generationResult.lines.map((l) => ({
        numbers: l.numbers,
        superStar: l.superStar,
      })),
    };
    await saveLocalPlay(batch);
    if (ownerAuthorized && userUid) {
      await savePlayToCloud(userUid, batch);
    }
    setPlays((prev) => [batch, ...prev]);
    setSavedFeedback(true);
  };

  const handleDeletePlay = async (id: string) => {
    await deleteLocalPlay(id);
    if (ownerAuthorized && userUid) {
      await deletePlayFromCloud(userUid, id);
    }
    setPlays((prev) => prev.filter((p) => p.id !== id));
  };

  const handleSaveVaultKey = async (
    apiKey: string,
    pin: string,
    rememberOnDevice: boolean
  ) => {
    const payload = await encryptApiKey(apiKey, pin);
    await saveLocalVault(payload);
    if (ownerAuthorized && userUid) {
      await saveVaultToCloud(userUid, payload);
    }
    setVaultPayload(payload);
    const cleanKey = apiKey.trim();
    setGeminiKeyInRam(cleanKey);
    if (rememberOnDevice) {
      await saveDeviceRememberedKey(cleanKey);
    } else {
      await clearDeviceRememberedKey();
    }
  };

  const handleUnlockVault = async (pin: string, rememberOnDevice: boolean) => {
    if (!vaultPayload) throw new Error("Nessun Vault configurato.");
    const plain = await decryptApiKey(vaultPayload, pin);
    setGeminiKeyInRam(plain);
    if (rememberOnDevice) {
      await saveDeviceRememberedKey(plain);
    } else {
      await clearDeviceRememberedKey();
    }
  };

  const handleLockVault = () => {
    setGeminiKeyInRam(null);
    void clearDeviceRememberedKey();
  };

  const handleDeleteVault = async () => {
    await deleteLocalVault();
    await clearDeviceRememberedKey();
    if (ownerAuthorized && userUid) {
      await deleteVaultFromCloud(userUid);
    }
    setVaultPayload(null);
    setGeminiKeyInRam(null);
  };

  const handleToggleAutoUnlock = async (enabled: boolean) => {
    setAutoUnlockEnabled(enabled);
    setAutoUnlockOnDevice(enabled);
    if (enabled && geminiKeyInRam) {
      await saveDeviceRememberedKey(geminiKeyInRam);
    } else if (!enabled) {
      await clearDeviceRememberedKey();
    }
  };

  const handleAskAiNote = async () => {
    if (!generationResult || !geminiKeyInRam) return;
    setAiLoading(true);
    try {
      const note = await generateAiStatisticalNote(
        generationResult.lines,
        index,
        geminiKeyInRam
      );
      setAiNote(note);
    } catch (err) {
      setAiNote(err instanceof Error ? err.message : "Impossibile ottenere nota AI.");
    } finally {
      setAiLoading(false);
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
            <button
              type="button"
              onClick={handleSyncDrawsNow}
              disabled={syncing}
              title="Aggiorna estrazioni archivio"
              className={`min-h-[36px] inline-flex items-center gap-1 rounded-full px-2.5 text-[11px] font-bold ${
                syncRecommended
                  ? "bg-amber-400 text-slate-950"
                  : "bg-emerald-500/15 text-emerald-300 ring-1 ring-emerald-500/30"
              }`}
            >
              <RefreshCw className={`h-3.5 w-3.5 ${syncing ? "animate-spin" : ""}`} />
              <span className="hidden sm:inline">{syncing ? "Sync..." : "Aggiorna"}</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab("regole")}
              className={`min-h-[36px] inline-flex items-center gap-1 rounded-full px-2.5 text-[11px] font-bold ring-1 ${
                geminiKeyInRam
                  ? "bg-indigo-500/20 text-indigo-200 ring-indigo-400/40"
                  : "bg-slate-800 text-slate-300 ring-white/10"
              }`}
            >
              {geminiKeyInRam ? (
                <Sparkles className="h-3.5 w-3.5 text-indigo-300" />
              ) : (
                <KeyRound className="h-3.5 w-3.5 text-amber-300" />
              )}
              <span>{geminiKeyInRam ? "AI Attiva" : "Vault"}</span>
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
            includeSuperStar={includeSuperStar}
            onToggleSuperStar={setIncludeSuperStar}
            activeProfile={rulesConfig.profileId}
            onSelectProfile={handleSelectProfile}
            spaceEstimate={spaceEstimate}
            result={generationResult}
            onGenerate={handleGenerate}
            onSavePlay={handleSavePlay}
            savedFeedback={savedFeedback}
            vaultUnlocked={Boolean(geminiKeyInRam)}
            aiNote={aiNote}
            aiLoading={aiLoading}
            onAskAiNote={handleAskAiNote}
            onOpenVaultTab={() => setActiveTab("regole")}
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
            syncRecommended={syncRecommended}
            syncing={syncing}
            syncMessage={syncMessage}
            vaultUnlocked={Boolean(geminiKeyInRam)}
            onSyncNow={handleSyncDrawsNow}
            onAddManualDraw={handleAddManualDraw}
            onOpenVaultTab={() => setActiveTab("regole")}
          />
        )}

        {activeTab === "regole" && (
          <RulesAndVaultView
            rulesConfig={rulesConfig}
            spaceEstimate={spaceEstimate}
            onSelectProfile={handleSelectProfile}
            onToggleRule={handleToggleRule}
            onResetDefaultRules={() => handleSelectProfile("ultra_rigorous")}
            vaultPayload={vaultPayload}
            vaultUnlocked={Boolean(geminiKeyInRam)}
            autoUnlockOnDevice={autoUnlockOnDevice}
            onToggleAutoUnlock={handleToggleAutoUnlock}
            onSaveVaultKey={handleSaveVaultKey}
            onUnlockVault={handleUnlockVault}
            onLockVault={handleLockVault}
            onDeleteVault={handleDeleteVault}
            firebaseConfigured={firebaseConfigured}
            userEmail={userEmail}
            ownerAuthorized={ownerAuthorized}
            onSignInGoogle={async () => {
              await signInOwnerWithGoogle();
            }}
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
              { id: "regole", label: "Regole & AI", icon: SlidersHorizontal },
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
