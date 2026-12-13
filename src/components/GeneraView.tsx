import { useState } from "react";
import {
  BookmarkPlus,
  Check,
  Copy,
  Download,
  Share2,
  ShieldCheck,
  Star,
  Wand2,
} from "lucide-react";
import { PROFILE_META } from "../engine/rules";
import type {
  CombinationSpaceEstimate,
  CoverageMode,
  GenerationResult,
  GenerationStrategy,
  ProfileId,
} from "../engine/types";
import { NumberBall } from "./NumberBall";

interface GeneraViewProps {
  count: number;
  onChangeCount: (n: number) => void;
  strategy: GenerationStrategy;
  onChangeStrategy: (s: GenerationStrategy) => void;
  coverageMode: CoverageMode;
  onChangeCoverageMode: (m: CoverageMode) => void;
  includeSuperStar: boolean;
  onToggleSuperStar: (v: boolean) => void;
  activeProfile: ProfileId;
  onSelectProfile: (p: Exclude<ProfileId, "custom">) => void;
  spaceEstimate: CombinationSpaceEstimate | null;
  result: GenerationResult | null;
  onGenerate: () => void;
  onSavePlay: () => Promise<void>;
  savedFeedback: boolean;
  errorMessage: string | null;
}

const QUICK_COUNTS = [2, 4, 6, 10, 20];

const STRATEGIES: Array<{ id: GenerationStrategy; label: string; desc: string }> = [
  { id: "smart", label: "Tiche Smart", desc: "Spie + Tensione + Trend" },
  { id: "uniform", label: "Casuale Pura", desc: "Equiprobabile filtrata" },
  { id: "frequent", label: "Frequenti", desc: "Peso numeri più estratti" },
  { id: "overdue", label: "Ritardatari", desc: "Peso assenze elevate" },
  { id: "mixed", label: "Mix", desc: "Equilibrio frequenze/ritardi" },
];

function formatMillions(n: number): string {
  return `${(n / 1_000_000).toFixed(1).replace(".", ",")}M`;
}

function formatResultAsText(res: GenerationResult): string {
  const covLabel = res.coverageMode === "disjoint" ? "Copertura Massima" : "Standard";
  const header = `Tiche SuperEnalotto (${res.lines.length} sestine • ${covLabel} ${res.uniqueNumbersCovered}/90 • Archivio ${res.archiveCount} concorsi al ${res.latestDrawDate ?? "N/D"})`;
  const rows = res.lines.map((line, i) => {
    const nums = line.numbers.map((n) => String(n).padStart(2, "0")).join(" - ");
    const ss = line.superStar !== null ? `  [SS ${String(line.superStar).padStart(2, "0")}]` : "";
    return `${String(i + 1).padStart(2, "0")}) ${nums}${ss}`;
  });
  return [header, ...rows].join("\n");
}

function formatResultAsCsv(res: GenerationResult): string {
  const header = "Sestina;N1;N2;N3;N4;N5;N6;SuperStar;Somma;Pari;Bassi;Lift";
  const rows = res.lines.map((line, i) =>
    [
      i + 1,
      ...line.numbers,
      line.superStar ?? "",
      line.metrics.sum,
      line.metrics.evenCount,
      line.metrics.lowCount,
      line.metrics.avgPairLift.toFixed(2),
    ].join(";")
  );
  return [header, ...rows].join("\n");
}

export function GeneraView({
  count,
  onChangeCount,
  strategy,
  onChangeStrategy,
  coverageMode,
  onChangeCoverageMode,
  includeSuperStar,
  onToggleSuperStar,
  activeProfile,
  onSelectProfile,
  spaceEstimate,
  result,
  onGenerate,
  onSavePlay,
  savedFeedback,
  errorMessage,
}: GeneraViewProps) {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    if (!result) return;
    await navigator.clipboard.writeText(formatResultAsText(result));
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  const handleShare = async () => {
    if (!result) return;
    const text = formatResultAsText(result);
    if (navigator.share) {
      try {
        await navigator.share({ title: "Sestine Tiche SuperEnalotto", text });
        return;
      } catch {
        // Fallback to clipboard if user cancels or share unavailable
      }
    }
    await handleCopy();
  };

  const handleDownload = (format: "txt" | "csv") => {
    if (!result) return;
    const content = format === "csv" ? formatResultAsCsv(result) : formatResultAsText(result);
    const blob = new Blob([content], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `tiche_sestine_${new Date().toISOString().slice(0, 10)}.${format}`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-4">
      {/* Live Profile Selector */}
      <section className="rounded-2xl border border-white/10 bg-slate-900/75 p-3.5 shadow-lg">
        <div className="flex items-center justify-between gap-2 mb-2.5">
          <span className="text-xs font-semibold uppercase tracking-wider text-slate-400">
            Profilo Esclusione
          </span>
          {spaceEstimate && (
            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-300 ring-1 ring-emerald-500/30">
              Restano {formatMillions(spaceEstimate.remainingCount)} (-{spaceEstimate.eliminatedPct}%)
            </span>
          )}
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
          {(Object.keys(PROFILE_META) as Array<Exclude<ProfileId, "custom">>).map((pid) => {
            const meta = PROFILE_META[pid];
            const selected = activeProfile === pid;
            return (
              <button
                key={pid}
                type="button"
                onClick={() => onSelectProfile(pid)}
                className={`min-h-[54px] rounded-xl px-2.5 py-2 text-left transition active:scale-[0.98] ${
                  selected
                    ? "bg-emerald-500/20 ring-2 ring-emerald-400 text-white"
                    : "bg-slate-800/70 ring-1 ring-white/10 text-slate-300 hover:bg-slate-800"
                }`}
              >
                <div className="flex items-center justify-between gap-1">
                  <span className="text-xs font-bold">{meta.label}</span>
                  <span className="text-[10px] font-semibold text-amber-300">
                    {meta.approxRemaining}
                  </span>
                </div>
                <p className="mt-0.5 text-[10px] leading-tight text-slate-400 line-clamp-1">
                  {meta.tagline}
                </p>
              </button>
            );
          })}
        </div>
        {activeProfile === "custom" && (
          <p className="mt-2 text-[11px] text-amber-300">
            Profilo personalizzato attivo (modificato nella scheda Regole).
          </p>
        )}
      </section>

      {/* Controls Card */}
      <section className="rounded-2xl border border-white/10 bg-slate-900/75 p-4 shadow-lg space-y-4">
        {/* Quantity */}
        <div>
          <div className="flex items-center justify-between mb-2">
            <label htmlFor="sestine-count" className="text-sm font-semibold text-slate-200">
              Numero di sestine da giocare
            </label>
            <span className="rounded-lg bg-slate-800 px-2.5 py-1 text-sm font-extrabold text-amber-300 tabular-nums">
              {count}
            </span>
          </div>
          <div className="flex items-center gap-1.5 mb-2.5 overflow-x-auto no-scrollbar">
            {QUICK_COUNTS.map((n) => (
              <button
                key={n}
                type="button"
                onClick={() => onChangeCount(n)}
                className={`min-h-[40px] min-w-[46px] flex-1 rounded-xl text-xs font-bold transition ${
                  count === n
                    ? "bg-amber-400 text-slate-950 shadow"
                    : "bg-slate-800 text-slate-300 ring-1 ring-white/10"
                }`}
              >
                {n}
              </button>
            ))}
          </div>
          <input
            id="sestine-count"
            type="range"
            min={2}
            max={100}
            value={count}
            onChange={(e) => onChangeCount(Number(e.target.value))}
            className="w-full accent-emerald-400 h-2 bg-slate-800 rounded-lg cursor-pointer"
          />
          <div className="flex justify-between text-[10px] text-slate-500 mt-1">
            <span>Min 2</span>
            <span>Max 100 sestine</span>
          </div>
        </div>

        {/* Strategy */}
        <div>
          <span className="block text-xs font-semibold uppercase tracking-wider text-slate-400 mb-2">
            Strategia di Campionamento
          </span>
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
            {STRATEGIES.map((s) => {
              const active = strategy === s.id;
              return (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => onChangeStrategy(s.id)}
                  className={`min-h-[48px] rounded-xl px-2.5 py-2 text-left transition ${
                    active
                      ? "bg-sky-500/20 ring-2 ring-sky-400 text-white"
                      : "bg-slate-800/70 ring-1 ring-white/10 text-slate-300"
                  }`}
                >
                  <div className="text-xs font-bold">{s.label}</div>
                  <div className="text-[10px] text-slate-400">{s.desc}</div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Coverage Mode */}
        <div>
          <span className="block text-xs font-semibold uppercase tracking-wider text-slate-400 mb-2">
            Copertura del Lotto (1–90)
          </span>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => onChangeCoverageMode("disjoint")}
              className={`min-h-[48px] rounded-xl px-3 py-2 text-left transition ${
                coverageMode === "disjoint"
                  ? "bg-emerald-500/20 ring-2 ring-emerald-400 text-white"
                  : "bg-slate-800/70 ring-1 ring-white/10 text-slate-300"
              }`}
            >
              <div className="text-xs font-bold">Copertura Massima (0 ripetizioni)</div>
              <div className="text-[10px] text-slate-400">
                Nessun numero ripetuto tra sestine (fino a 15 righe = 90/90)
              </div>
            </button>
            <button
              type="button"
              onClick={() => onChangeCoverageMode("standard")}
              className={`min-h-[48px] rounded-xl px-3 py-2 text-left transition ${
                coverageMode === "standard"
                  ? "bg-sky-500/20 ring-2 ring-sky-400 text-white"
                  : "bg-slate-800/70 ring-1 ring-white/10 text-slate-300"
              }`}
            >
              <div className="text-xs font-bold">Standard (≤2 comuni • R05)</div>
              <div className="text-[10px] text-slate-400">
                Diversificazione classica fino a 2 numeri condivisi
              </div>
            </button>
          </div>
        </div>

        {/* SuperStar Toggle + Primary CTA */}
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 pt-1">
          <button
            type="button"
            onClick={() => onToggleSuperStar(!includeSuperStar)}
            className={`min-h-[48px] flex items-center justify-between gap-3 rounded-xl px-3.5 py-2.5 ring-1 transition ${
              includeSuperStar
                ? "bg-amber-400/15 ring-amber-400/60 text-amber-200"
                : "bg-slate-800/70 ring-white/10 text-slate-300"
            }`}
          >
            <span className="inline-flex items-center gap-2 text-sm font-semibold">
              <Star className={`h-4 w-4 ${includeSuperStar ? "fill-amber-400 text-amber-400" : ""}`} />
              Includi SuperStar
            </span>
            <span
              className={`text-xs font-bold px-2 py-0.5 rounded-full ${
                includeSuperStar ? "bg-amber-400 text-slate-950" : "bg-slate-700 text-slate-300"
              }`}
            >
              {includeSuperStar ? "ON" : "OFF"}
            </span>
          </button>

          <button
            type="button"
            onClick={onGenerate}
            className="min-h-[52px] flex-1 inline-flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-emerald-400 via-emerald-500 to-teal-500 px-5 py-3 text-base font-extrabold text-slate-950 shadow-lg shadow-emerald-500/25 transition active:scale-[0.98]"
          >
            <Wand2 className="h-5 w-5" />
            Genera {count} Sestine
          </button>
        </div>

        {errorMessage && (
          <div className="rounded-xl bg-rose-500/15 border border-rose-500/40 px-3 py-2 text-xs text-rose-200">
            {errorMessage}
          </div>
        )}
      </section>

      {/* Results */}
      {result && (
        <section className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 px-1">
            <div className="flex flex-wrap items-center gap-2">
              <ShieldCheck className="h-4 w-4 text-emerald-400" />
              <span className="text-xs font-semibold text-emerald-300">
                {result.lines[0]?.passedRulesCount ?? 0}/{result.lines[0]?.totalActiveRulesCount ?? 0} Regole • {result.durationMs} ms
              </span>
              <span className="rounded-full bg-sky-500/15 px-2.5 py-0.5 text-[11px] font-bold text-sky-200 ring-1 ring-sky-400/30">
                Copertura: {result.uniqueNumbersCovered}/90 ({result.coveragePct}%) • Max comuni: {result.maxIntraBatchOverlap}
              </span>
            </div>
            {result.relaxedBatchOverlap && (
              <span className="text-[11px] text-amber-300">
                Sovrapposizione adattata per completare tutte le {result.lines.length} sestine con i filtri attivi
              </span>
            )}
          </div>

          {/* Action Bar */}
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
            <button
              type="button"
              onClick={handleShare}
              className="min-h-[44px] inline-flex items-center justify-center gap-1.5 rounded-xl bg-slate-800 px-3 py-2 text-xs font-bold text-slate-100 ring-1 ring-white/10 active:scale-95"
            >
              <Share2 className="h-4 w-4 text-sky-400" />
              Condividi
            </button>
            <button
              type="button"
              onClick={handleCopy}
              className="min-h-[44px] inline-flex items-center justify-center gap-1.5 rounded-xl bg-slate-800 px-3 py-2 text-xs font-bold text-slate-100 ring-1 ring-white/10 active:scale-95"
            >
              {copied ? <Check className="h-4 w-4 text-emerald-400" /> : <Copy className="h-4 w-4" />}
              {copied ? "Copiato" : "Copia"}
            </button>
            <button
              type="button"
              onClick={() => handleDownload("txt")}
              className="min-h-[44px] inline-flex items-center justify-center gap-1.5 rounded-xl bg-slate-800 px-3 py-2 text-xs font-bold text-slate-100 ring-1 ring-white/10 active:scale-95"
            >
              <Download className="h-4 w-4" />
              TXT
            </button>
            <button
              type="button"
              onClick={() => handleDownload("csv")}
              className="min-h-[44px] inline-flex items-center justify-center gap-1.5 rounded-xl bg-slate-800 px-3 py-2 text-xs font-bold text-slate-100 ring-1 ring-white/10 active:scale-95"
            >
              <Download className="h-4 w-4" />
              CSV
            </button>
            <button
              type="button"
              onClick={onSavePlay}
              className={`col-span-2 sm:col-span-1 min-h-[44px] inline-flex items-center justify-center gap-1.5 rounded-xl px-3 py-2 text-xs font-bold transition active:scale-95 ${
                savedFeedback
                  ? "bg-emerald-500 text-slate-950"
                  : "bg-amber-400/20 text-amber-200 ring-1 ring-amber-400/50"
              }`}
            >
              {savedFeedback ? <Check className="h-4 w-4" /> : <BookmarkPlus className="h-4 w-4" />}
              {savedFeedback ? "Salvata!" : "Salva Giocata"}
            </button>
          </div>

          {/* Lines Grid */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
            {result.lines.map((line, idx) => (
              <article
                key={`${idx}-${line.numbers.join("-")}`}
                className="rounded-2xl border border-white/10 bg-slate-900/85 p-3.5 shadow-md"
              >
                <div className="flex items-center justify-between gap-2 mb-2.5">
                  <span className="text-xs font-bold uppercase tracking-wider text-slate-400">
                    Sestina #{String(idx + 1).padStart(2, "0")}
                  </span>
                  <span className="text-[11px] font-medium text-emerald-300">
                    Max storiche: ≤{line.metrics.maxHistoricalOverlap}/6
                  </span>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {line.numbers.map((num) => (
                    <NumberBall key={num} value={num} />
                  ))}
                  {line.superStar !== null && (
                    <div className="flex items-center gap-1.5 pl-1 border-l border-white/10">
                      <span className="text-[10px] font-bold uppercase text-amber-300">SS</span>
                      <NumberBall value={line.superStar} variant="superstar" />
                    </div>
                  )}
                </div>

                <div className="mt-3 flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-slate-400">
                  <span>Somma: <strong className="text-slate-200">{line.metrics.sum}</strong></span>
                  <span>Pari/Disp: <strong className="text-slate-200">{line.metrics.evenCount}/{line.metrics.oddCount}</strong></span>
                  <span>Bassi/Alti: <strong className="text-slate-200">{line.metrics.lowCount}/{line.metrics.highCount}</strong></span>
                  <span>Amp: <strong className="text-slate-200">{line.metrics.spread}</strong></span>
                  <span>Rit. medio: <strong className="text-slate-200">{line.metrics.avgDelay}</strong></span>
                  <span>Lift: <strong className="text-emerald-300">{line.metrics.avgPairLift.toFixed(2)}</strong></span>
                </div>
              </article>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
