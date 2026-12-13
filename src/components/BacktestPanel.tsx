import { useState } from "react";
import { Award, FlaskConical, Play, ShieldCheck, Sparkles } from "lucide-react";
import {
  runWalkForwardBacktest,
  type BacktestResult,
  type BacktestSideSummary,
} from "../engine/backtester";
import { createProfileConfig, PROFILE_META } from "../engine/rules";
import type {
  CoverageMode,
  DrawRecord,
  GenerationStrategy,
  ProfileId,
  RulesConfig,
} from "../engine/types";
import { NumberBall } from "./NumberBall";

interface BacktestPanelProps {
  draws: DrawRecord[];
  rulesConfig: RulesConfig;
  defaultStrategy: GenerationStrategy;
  defaultCoverageMode: CoverageMode;
}

const WINDOW_OPTIONS = [50, 100, 200] as const;
const LINE_COUNT_OPTIONS = [2, 4, 6, 10, 15] as const;

const STRATEGY_LABELS: Array<{ id: GenerationStrategy; label: string }> = [
  { id: "smart", label: "Tiche Smart" },
  { id: "uniform", label: "Casuale Pura" },
  { id: "frequent", label: "Frequenti" },
  { id: "overdue", label: "Ritardatari" },
  { id: "mixed", label: "Mix" },
];

function SummaryCard({
  title,
  accent,
  summary,
  windowDraws,
}: {
  title: string;
  accent: "emerald" | "slate";
  summary: BacktestSideSummary;
  windowDraws: number;
}) {
  const isTiche = accent === "emerald";
  const ringClass = isTiche
    ? "border-emerald-400/35 bg-emerald-950/20"
    : "border-white/10 bg-slate-950/60";
  const matchedSet = new Set(summary.bestHit?.matchedNumbers ?? []);

  return (
    <article className={`rounded-2xl border p-3.5 space-y-3 ${ringClass}`}>
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5">
          {isTiche ? (
            <Sparkles className="h-4 w-4 text-emerald-400" />
          ) : (
            <FlaskConical className="h-4 w-4 text-slate-400" />
          )}
          <h3 className="text-sm font-extrabold text-white">{title}</h3>
        </div>
        <span className="text-[11px] font-semibold text-slate-400">
          {summary.totalLinesPlayed} sestine
        </span>
      </div>

      <div className="grid grid-cols-3 gap-2">
        <div className="rounded-xl bg-slate-900/80 p-2 text-center">
          <div className="text-[10px] text-slate-400">Concorsi 2+</div>
          <div className={`text-base font-extrabold ${isTiche ? "text-emerald-300" : "text-white"}`}>
            {summary.drawsWithAtLeastTwo}/{windowDraws}
          </div>
          <div className="text-[10px] font-bold text-amber-300">{summary.drawsWithPrizePct}%</div>
        </div>
        <div className="rounded-xl bg-slate-900/80 p-2 text-center">
          <div className="text-[10px] text-slate-400">Media Numeri</div>
          <div className="text-base font-extrabold text-sky-300">
            {summary.avgUniqueNumbersPerDraw}
          </div>
          <div className="text-[10px] text-slate-500">su 90 / conc.</div>
        </div>
        <div className="rounded-xl bg-slate-900/80 p-2 text-center">
          <div className="text-[10px] text-slate-400">Punti Totali</div>
          <div className="text-base font-extrabold text-white">{summary.totalMatchedNumbers}</div>
          <div className="text-[10px] text-slate-500">estratti presi</div>
        </div>
      </div>

      {/* Category breakdown */}
      <div className="flex flex-wrap gap-1.5 text-[11px]">
        <span className="rounded-lg bg-slate-900 px-2 py-1 text-slate-200 font-bold">
          2 punti: <strong className="text-emerald-300">{summary.hitCounts.hit2}</strong>
        </span>
        <span className="rounded-lg bg-slate-900 px-2 py-1 text-slate-200 font-bold">
          3 punti: <strong className="text-amber-300">{summary.hitCounts.hit3}</strong>
        </span>
        <span className="rounded-lg bg-slate-900 px-2 py-1 text-slate-200 font-bold">
          4 punti: <strong className="text-sky-300">{summary.hitCounts.hit4}</strong>
        </span>
        {(summary.hitCounts.hit5 > 0 ||
          summary.hitCounts.hit5Plus1 > 0 ||
          summary.hitCounts.hit6 > 0) && (
          <span className="rounded-lg bg-amber-400/20 px-2 py-1 text-amber-200 font-extrabold ring-1 ring-amber-400/40">
            5+: {summary.hitCounts.hit5 + summary.hitCounts.hit5Plus1 + summary.hitCounts.hit6}
          </span>
        )}
      </div>

      {summary.bestHit && (
        <div className="rounded-xl bg-slate-900/80 p-2.5 space-y-1.5">
          <div className="flex items-center justify-between gap-2 text-[11px]">
            <span className="inline-flex items-center gap-1 font-bold text-amber-300">
              <Award className="h-3.5 w-3.5" />
              Miglior riscontro: {summary.bestHit.matchedCount}
              {summary.bestHit.matchedJolly ? "+1" : ""} punti
            </span>
            <span className="text-slate-400">{summary.bestHit.drawDateDisplay}</span>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {summary.bestHit.lineNumbers.map((n) => (
              <NumberBall
                key={n}
                value={n}
                size="sm"
                variant={matchedSet.has(n) ? "matched" : "default"}
              />
            ))}
          </div>
        </div>
      )}
    </article>
  );
}

export function BacktestPanel({
  draws,
  rulesConfig,
  defaultStrategy,
  defaultCoverageMode,
}: BacktestPanelProps) {
  const [windowDraws, setWindowDraws] = useState<number>(100);
  const [linesPerDraw, setLinesPerDraw] = useState<number>(4);
  const [profileChoice, setProfileChoice] = useState<ProfileId>(rulesConfig.profileId);
  const [strategy, setStrategy] = useState<GenerationStrategy>(defaultStrategy);
  const [coverageMode, setCoverageMode] = useState<CoverageMode>(defaultCoverageMode);
  const [running, setRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<BacktestResult | null>(null);

  const handleRun = () => {
    if (draws.length < 130) {
      setError("Servono almeno 130 concorsi in archivio per eseguire un backtest storico.");
      return;
    }
    setError(null);
    setRunning(true);

    setTimeout(() => {
      try {
        const chosenRules =
          profileChoice === "custom"
            ? rulesConfig
            : createProfileConfig(profileChoice);

        const res = runWalkForwardBacktest(draws, {
          windowDraws,
          linesPerDraw,
          rules: chosenRules,
          strategy,
          coverageMode,
        });
        setResult(res);
      } catch (err) {
        setError(err instanceof Error ? err.message : "Errore durante il backtest.");
      } finally {
        setRunning(false);
      }
    }, 20);
  };

  return (
    <div className="space-y-4">
      <section className="rounded-2xl border border-white/10 bg-slate-900/75 p-4 space-y-4">
        <div className="flex items-start justify-between gap-2">
          <div>
            <h2 className="text-sm font-bold text-white flex items-center gap-2">
              <FlaskConical className="h-4 w-4 text-emerald-400" />
              Simulatore Storico Walk-Forward
            </h2>
            <p className="text-[11px] text-slate-400 mt-0.5">
              Simula le giocate concorso dopo concorso usando solo lo storico passato a quella data (zero dati futuri) e confronta Tiche con una selezione casuale pura.
            </p>
          </div>
        </div>

        {/* Window & Lines */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <span className="block text-[11px] font-bold uppercase tracking-wider text-slate-400 mb-1.5">
              Finestra di Test
            </span>
            <div className="grid grid-cols-3 gap-1.5">
              {WINDOW_OPTIONS.map((w) => (
                <button
                  key={w}
                  type="button"
                  onClick={() => setWindowDraws(w)}
                  className={`min-h-[38px] rounded-xl text-xs font-bold transition ${
                    windowDraws === w
                      ? "bg-emerald-500 text-slate-950"
                      : "bg-slate-800 text-slate-300 ring-1 ring-white/10"
                  }`}
                >
                  {w} concorsi
                </button>
              ))}
            </div>
          </div>

          <div>
            <span className="block text-[11px] font-bold uppercase tracking-wider text-slate-400 mb-1.5">
              Sestine per Concorso
            </span>
            <div className="grid grid-cols-5 gap-1.5">
              {LINE_COUNT_OPTIONS.map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => setLinesPerDraw(c)}
                  className={`min-h-[38px] rounded-xl text-xs font-bold transition ${
                    linesPerDraw === c
                      ? "bg-amber-400 text-slate-950"
                      : "bg-slate-800 text-slate-300 ring-1 ring-white/10"
                  }`}
                >
                  {c}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Profile & Coverage */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label
              htmlFor="bt-profile"
              className="block text-[11px] font-bold uppercase tracking-wider text-slate-400 mb-1.5"
            >
              Profilo Regole
            </label>
            <select
              id="bt-profile"
              value={profileChoice}
              onChange={(e) => setProfileChoice(e.target.value as ProfileId)}
              className="w-full min-h-[40px] rounded-xl bg-slate-950 px-3 text-xs font-bold text-slate-100 ring-1 ring-white/10"
            >
              {(Object.keys(PROFILE_META) as Array<Exclude<ProfileId, "custom">>).map((pid) => (
                <option key={pid} value={pid}>
                  {PROFILE_META[pid].label}
                </option>
              ))}
              {rulesConfig.profileId === "custom" && (
                <option value="custom">Personalizzato (scheda Regole)</option>
              )}
            </select>
          </div>

          <div>
            <span className="block text-[11px] font-bold uppercase tracking-wider text-slate-400 mb-1.5">
              Copertura del Lotto
            </span>
            <div className="grid grid-cols-2 gap-1.5">
              <button
                type="button"
                onClick={() => setCoverageMode("disjoint")}
                className={`min-h-[40px] rounded-xl px-2 text-xs font-bold transition ${
                  coverageMode === "disjoint"
                    ? "bg-emerald-500/25 text-emerald-200 ring-2 ring-emerald-400"
                    : "bg-slate-800 text-slate-300 ring-1 ring-white/10"
                }`}
              >
                Zero Ripetizioni
              </button>
              <button
                type="button"
                onClick={() => setCoverageMode("standard")}
                className={`min-h-[40px] rounded-xl px-2 text-xs font-bold transition ${
                  coverageMode === "standard"
                    ? "bg-sky-500/20 text-sky-200 ring-2 ring-sky-400"
                    : "bg-slate-800 text-slate-300 ring-1 ring-white/10"
                }`}
              >
                Standard (≤2)
              </button>
            </div>
          </div>
        </div>

        {/* Strategy */}
        <div>
          <span className="block text-[11px] font-bold uppercase tracking-wider text-slate-400 mb-1.5">
            Strategia Tiche
          </span>
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-1.5">
            {STRATEGY_LABELS.map((s) => (
              <button
                key={s.id}
                type="button"
                onClick={() => setStrategy(s.id)}
                className={`min-h-[38px] rounded-xl px-2 text-xs font-bold transition ${
                  strategy === s.id
                    ? "bg-sky-500/25 text-white ring-2 ring-sky-400"
                    : "bg-slate-800 text-slate-300 ring-1 ring-white/10"
                }`}
              >
                {s.label}
              </button>
            ))}
          </div>
        </div>

        <button
          type="button"
          disabled={running}
          onClick={handleRun}
          className="w-full min-h-[48px] inline-flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-emerald-400 to-teal-500 px-4 text-sm font-extrabold text-slate-950 shadow-lg shadow-emerald-500/20 disabled:opacity-60"
        >
          <Play className="h-4 w-4 fill-slate-950" />
          {running
            ? `Simulazione in corso (${windowDraws} concorsi)...`
            : `Avvia Simulazione su ${windowDraws} Concorsi`}
        </button>

        {error && (
          <p className="rounded-xl bg-rose-500/15 border border-rose-500/40 px-3 py-2 text-xs text-rose-200">
            {error}
          </p>
        )}
      </section>

      {result && (
        <section className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 px-1">
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-300">
              <ShieldCheck className="h-4 w-4" />
              Backtest completato su {result.windowDraws} concorsi × {result.linesPerDraw} sestine
            </span>
            <span className="text-[11px] text-slate-400">Tempo: {result.durationMs} ms</span>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
            <SummaryCard
              title={`Tiche (${STRATEGY_LABELS.find((s) => s.id === strategy)?.label ?? strategy})`}
              accent="emerald"
              summary={result.tiche}
              windowDraws={result.windowDraws}
            />
            <SummaryCard
              title="Casuale Pura (Baseline)"
              accent="slate"
              summary={result.baseline}
              windowDraws={result.windowDraws}
            />
          </div>
        </section>
      )}
    </div>
  );
}
