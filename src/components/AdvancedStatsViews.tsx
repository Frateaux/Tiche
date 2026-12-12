import { useMemo, useState } from "react";
import {
  Activity,
  Compass,
  Flame,
  Gauge,
  Grid3X3,
  Layers,
  Link2,
  Snowflake,
  Sparkles,
  Star,
  TrendingDown,
  TrendingUp,
} from "lucide-react";
import {
  computeHeatmapTrend,
  computePairAnalytics,
  computePositionAndBonusStats,
  computeRecentTrend,
  computeSpyAnalytics,
  computeTensionAndTriples,
  sliceDrawsByPeriod,
  type PeriodFilter,
} from "../engine/advancedStats";
import type { HistoricalIndex } from "../engine/historicalIndex";
import { NumberBall } from "./NumberBall";

const PERIOD_OPTIONS: Array<{ id: PeriodFilter; label: string }> = [
  { id: "all", label: "Tutto (20 anni)" },
  { id: "5y", label: "5 Anni" },
  { id: "1y", label: "1 Anno" },
  { id: "100", label: "Ultimi 100" },
];

const DECINA_LABELS = [
  "1–10",
  "11–20",
  "21–30",
  "31–40",
  "41–50",
  "51–60",
  "61–70",
  "71–80",
  "81–90",
];

interface PairsAndSpiesPanelProps {
  index: HistoricalIndex;
  onExploreNumbers: (nums: number[]) => void;
}

export function PairsAndSpiesPanel({ index, onExploreNumbers }: PairsAndSpiesPanelProps) {
  const [period, setPeriod] = useState<PeriodFilter>("all");
  const [pairMode, setPairMode] = useState<"most" | "least" | "overdue">("most");
  const [focusNumber, setFocusNumber] = useState<number>(
    () => index.latestDraw?.numbers[0] ?? 29
  );
  const [spyMode, setSpyMode] = useState<"latest" | "single">("latest");

  const scopedDraws = useMemo(() => sliceDrawsByPeriod(index.draws, period), [index.draws, period]);
  const pairsData = useMemo(() => computePairAnalytics(scopedDraws), [scopedDraws]);
  const spyData = useMemo(() => computeSpyAnalytics(scopedDraws), [scopedDraws]);

  const displayedPairs =
    pairMode === "most"
      ? pairsData.topFrequentPairs
      : pairMode === "least"
        ? pairsData.leastFrequentPairs
        : pairsData.topOverduePairs;

  const companions = useMemo(
    () => pairsData.getCompanionsForNumber(focusNumber),
    [pairsData, focusNumber]
  );

  const singleSpies = useMemo(
    () => spyData.getSpiesForNumber(focusNumber),
    [spyData, focusNumber]
  );

  const activeSpies = spyMode === "latest" ? spyData.latestCombinedSpies : singleSpies;

  return (
    <div className="space-y-4">
      {/* Period selector */}
      <section className="rounded-2xl border border-white/10 bg-slate-900/75 p-3.5 space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-xs font-bold uppercase tracking-wider text-slate-400">
            Finestra Storica ({scopedDraws.length.toLocaleString("it-IT")} concorsi)
          </span>
          <span className="text-[11px] text-slate-400">
            Media attesa per coppia: <strong className="text-slate-200">{pairsData.expectedAvgPerPair}</strong>
          </span>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
          {PERIOD_OPTIONS.map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() => setPeriod(opt.id)}
              className={`min-h-[38px] rounded-xl px-2.5 text-xs font-bold transition ${
                period === opt.id
                  ? "bg-emerald-500 text-slate-950"
                  : "bg-slate-800 text-slate-300 ring-1 ring-white/10"
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>
      </section>

      {/* Global Pair Rankings */}
      <section className="rounded-2xl border border-white/10 bg-slate-900/75 p-3.5 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-emerald-300">
            <Link2 className="h-4 w-4" />
            Classifica Coppie (4.005 ambi)
          </div>
          <span className="text-[10px] text-slate-400">Tocca per vedere i concorsi</span>
        </div>

        <div className="grid grid-cols-3 gap-1.5">
          {(
            [
              { id: "most", label: "Più Frequenti" },
              { id: "least", label: "Meno Frequenti" },
              { id: "overdue", label: "Più Ritardatarie" },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setPairMode(tab.id)}
              className={`min-h-[38px] rounded-xl px-2 text-[11px] font-bold transition ${
                pairMode === tab.id
                  ? "bg-amber-400 text-slate-950"
                  : "bg-slate-800 text-slate-300 ring-1 ring-white/10"
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
          {displayedPairs.map((p, idx) => (
            <button
              key={`${p.a}-${p.b}`}
              type="button"
              onClick={() => onExploreNumbers([p.a, p.b])}
              className="flex items-center justify-between gap-2 rounded-xl bg-slate-950/70 px-3 py-2 text-left ring-1 ring-white/10 hover:ring-emerald-400/50 transition active:scale-[0.98]"
            >
              <div className="flex items-center gap-1.5">
                <span className="text-[10px] font-bold text-slate-500 w-4">#{idx + 1}</span>
                <NumberBall value={p.a} size="sm" />
                <NumberBall value={p.b} size="sm" />
              </div>
              <div className="text-right">
                <div className="text-xs font-extrabold text-white tabular-nums">{p.count}x</div>
                <div className="text-[10px] text-slate-400 tabular-nums">
                  rit. {p.delay}
                </div>
              </div>
            </button>
          ))}
        </div>
      </section>

      {/* Per-Number Companions (Simpatie & Antipatie) */}
      <section className="rounded-2xl border border-white/10 bg-slate-900/75 p-3.5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-xs font-bold uppercase tracking-wider text-sky-300 flex items-center gap-1.5">
              <Sparkles className="h-4 w-4" />
              Simpatie & Antipatie di un Numero
            </h3>
            <p className="text-[11px] text-slate-400 mt-0.5">
              Indice <strong>Lift &gt; 1</strong> = si accoppiano più spesso del caso
            </p>
          </div>
          <div className="flex items-center gap-2">
            <label htmlFor="focus-num" className="text-xs font-semibold text-slate-300">
              Numero:
            </label>
            <input
              id="focus-num"
              type="number"
              min={1}
              max={90}
              value={focusNumber}
              onChange={(e) => {
                const v = Math.max(1, Math.min(90, Number(e.target.value) || 1));
                setFocusNumber(v);
              }}
              className="w-16 min-h-[38px] rounded-xl bg-slate-950 px-2.5 text-center text-sm font-extrabold text-amber-300 ring-1 ring-white/15"
            />
          </div>
        </div>

        {index.latestDraw && (
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[10px] text-slate-400 mr-1">Ultima estrazione:</span>
            {index.latestDraw.numbers.map((n) => (
              <button
                key={n}
                type="button"
                onClick={() => setFocusNumber(n)}
                className={`rounded-full transition ${
                  focusNumber === n ? "ring-2 ring-amber-400" : "opacity-80 hover:opacity-100"
                }`}
              >
                <NumberBall value={n} size="sm" variant={focusNumber === n ? "matched" : "default"} />
              </button>
            ))}
          </div>
        )}

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          <div className="rounded-xl bg-slate-950/60 p-3 space-y-2 ring-1 ring-emerald-500/20">
            <div className="text-[11px] font-bold uppercase text-emerald-300">
              Top 8 Compagni del {String(focusNumber).padStart(2, "0")}
            </div>
            <div className="grid grid-cols-2 gap-1.5">
              {companions.bestCompanions.map((c) => (
                <button
                  key={c.number}
                  type="button"
                  onClick={() => onExploreNumbers([focusNumber, c.number])}
                  className="flex items-center justify-between rounded-lg bg-slate-900/90 px-2 py-1.5 text-left hover:ring-1 hover:ring-emerald-400/50"
                >
                  <NumberBall value={c.number} size="sm" />
                  <div className="text-right">
                    <div className="text-[11px] font-bold text-white">{c.count}x</div>
                    <div className="text-[10px] text-emerald-300">Lift {c.lift}</div>
                  </div>
                </button>
              ))}
            </div>
          </div>

          <div className="rounded-xl bg-slate-950/60 p-3 space-y-2 ring-1 ring-rose-500/20">
            <div className="text-[11px] font-bold uppercase text-rose-300">
              8 Compagni Rari col {String(focusNumber).padStart(2, "0")}
            </div>
            <div className="grid grid-cols-2 gap-1.5">
              {companions.worstCompanions.map((c) => (
                <button
                  key={c.number}
                  type="button"
                  onClick={() => onExploreNumbers([focusNumber, c.number])}
                  className="flex items-center justify-between rounded-lg bg-slate-900/90 px-2 py-1.5 text-left hover:ring-1 hover:ring-rose-400/50"
                >
                  <NumberBall value={c.number} size="sm" />
                  <div className="text-right">
                    <div className="text-[11px] font-bold text-white">{c.count}x</div>
                    <div className="text-[10px] text-rose-300">Lift {c.lift}</div>
                  </div>
                </button>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* Numeri Spia (t -> t+1) */}
      <section className="rounded-2xl border border-white/10 bg-slate-900/75 p-3.5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-xs font-bold uppercase tracking-wider text-amber-300 flex items-center gap-1.5">
              <Compass className="h-4 w-4" />
              Numeri &ldquo;Spia&rdquo; (Concorso Successivo t → t+1)
            </h3>
            <p className="text-[11px] text-slate-400 mt-0.5">
              Numeri usciti più spesso nel concorso immediatamente seguente ({spyData.totalTransitions} transizioni).
            </p>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-1.5">
          <button
            type="button"
            onClick={() => setSpyMode("latest")}
            className={`min-h-[38px] rounded-xl px-2.5 text-[11px] font-bold ${
              spyMode === "latest"
                ? "bg-amber-400 text-slate-950"
                : "bg-slate-800 text-slate-300 ring-1 ring-white/10"
            }`}
          >
            Dopo ultima ({spyData.latestDrawDateDisplay ?? "N/D"})
          </button>
          <button
            type="button"
            onClick={() => setSpyMode("single")}
            className={`min-h-[38px] rounded-xl px-2.5 text-[11px] font-bold ${
              spyMode === "single"
                ? "bg-amber-400 text-slate-950"
                : "bg-slate-800 text-slate-300 ring-1 ring-white/10"
            }`}
          >
            Dopo numero {String(focusNumber).padStart(2, "0")}
          </button>
        </div>

        <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-6 gap-2">
          {activeSpies.map((s) => (
            <button
              key={s.number}
              type="button"
              onClick={() => onExploreNumbers([s.number])}
              className="flex flex-col items-center gap-1 rounded-xl bg-slate-950/70 p-2 ring-1 ring-white/10 hover:ring-amber-400/50"
            >
              <NumberBall value={s.number} size="sm" />
              <span className="text-[11px] font-bold text-slate-200 tabular-nums">
                {s.count}x ({s.pct}%)
              </span>
            </button>
          ))}
        </div>
      </section>
    </div>
  );
}

interface HeatmapAndTrendPanelProps {
  index: HistoricalIndex;
  onExploreNumbers: (nums: number[]) => void;
}

export function HeatmapAndTrendPanel({ index, onExploreNumbers }: HeatmapAndTrendPanelProps) {
  const [windowSize, setWindowSize] = useState<50 | 100>(100);
  const [selectedCellNum, setSelectedCellNum] = useState<number>(
    () => index.latestDraw?.numbers[0] ?? 1
  );

  const heatmap = useMemo(
    () => computeHeatmapTrend(index.draws, windowSize),
    [index.draws, windowSize]
  );
  const trend = useMemo(() => computeRecentTrend(index.draws, 30), [index.draws]);
  const selectedCell = heatmap.cells[selectedCellNum - 1];

  const getCellStyle = (level: -2 | -1 | 0 | 1 | 2, isSelected: boolean) => {
    const ring = isSelected ? "ring-2 ring-white scale-105 z-10" : "ring-1 ring-white/10";
    if (level === 2) return `bg-rose-500/35 text-rose-100 ${ring}`;
    if (level === 1) return `bg-amber-500/25 text-amber-100 ${ring}`;
    if (level === -2) return `bg-sky-600/35 text-sky-100 ${ring}`;
    if (level === -1) return `bg-cyan-500/20 text-cyan-100 ${ring}`;
    return `bg-slate-800/75 text-slate-200 ${ring}`;
  };

  return (
    <div className="space-y-4">
      {/* 9x10 Heatmap Board */}
      <section className="rounded-2xl border border-white/10 bg-slate-900/75 p-3.5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-xs font-bold uppercase tracking-wider text-amber-300 flex items-center gap-1.5">
              <Grid3X3 className="h-4 w-4" />
              Mappa Termica Tabellone 1–90
            </h3>
            <p className="text-[11px] text-slate-400">
              Confronto ultimi {heatmap.windowSize} concorsi vs media storica
            </p>
          </div>
          <div className="flex gap-1.5">
            {([50, 100] as const).map((w) => (
              <button
                key={w}
                type="button"
                onClick={() => setWindowSize(w)}
                className={`min-h-[34px] rounded-lg px-2.5 text-xs font-bold ${
                  windowSize === w
                    ? "bg-emerald-500 text-slate-950"
                    : "bg-slate-800 text-slate-300 ring-1 ring-white/10"
                }`}
              >
                Ultimi {w}
              </button>
            ))}
          </div>
        </div>

        {/* Color Legend */}
        <div className="flex flex-wrap items-center gap-2 text-[10px] text-slate-300">
          <span className="inline-flex items-center gap-1">
            <span className="h-2.5 w-2.5 rounded bg-sky-600/70" /> Molto freddo
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="h-2.5 w-2.5 rounded bg-slate-700" /> Nella media
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="h-2.5 w-2.5 rounded bg-amber-500/60" /> Caldo
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="h-2.5 w-2.5 rounded bg-rose-500/70" /> Caldissimo
          </span>
        </div>

        <div className="grid grid-cols-10 gap-1">
          {heatmap.cells.map((cell) => (
            <button
              key={cell.number}
              type="button"
              onClick={() => setSelectedCellNum(cell.number)}
              className={`h-9 sm:h-10 rounded-lg text-xs font-extrabold tabular-nums transition ${getCellStyle(
                cell.heatLevel,
                selectedCellNum === cell.number
              )}`}
            >
              {cell.number}
            </button>
          ))}
        </div>

        {selectedCell && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-slate-950/75 p-3 ring-1 ring-white/10">
            <div className="flex items-center gap-2.5">
              <NumberBall value={selectedCell.number} />
              <div className="text-xs space-y-0.5">
                <div className="font-bold text-white">
                  Uscite ultimi {heatmap.windowSize}: {selectedCell.recentCount}x (
                  <span
                    className={
                      selectedCell.deltaPct >= 0 ? "text-emerald-300" : "text-sky-300"
                    }
                  >
                    {selectedCell.deltaPct >= 0 ? "+" : ""}
                    {selectedCell.deltaPct}%
                  </span>{" "}
                  vs media)
                </div>
                <div className="text-[11px] text-slate-400">
                  Storico: {selectedCell.historicalCount}x • Ritardo attuale:{" "}
                  <strong className="text-amber-300">{selectedCell.currentDelay}</strong> concorsi
                </div>
              </div>
            </div>
            <button
              type="button"
              onClick={() => onExploreNumbers([selectedCell.number])}
              className="min-h-[36px] rounded-xl bg-emerald-500/20 px-3 text-xs font-bold text-emerald-300 ring-1 ring-emerald-400/40"
            >
              Cerca in Archivio
            </button>
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          <div className="rounded-xl bg-slate-950/60 p-2.5 space-y-1.5">
            <div className="flex items-center gap-1.5 text-[11px] font-bold text-rose-300">
              <Flame className="h-3.5 w-3.5" />
              Top 8 in Forte Ascesa
            </div>
            <div className="flex flex-wrap gap-1.5">
              {heatmap.hottest.map((c) => (
                <button
                  key={c.number}
                  type="button"
                  onClick={() => setSelectedCellNum(c.number)}
                  className="inline-flex items-center gap-1 rounded-lg bg-slate-900 px-2 py-1 text-[11px] font-bold text-rose-200 ring-1 ring-rose-500/30"
                >
                  <span>{String(c.number).padStart(2, "0")}</span>
                  <span className="text-[10px] text-rose-300">+{c.deltaPct}%</span>
                </button>
              ))}
            </div>
          </div>

          <div className="rounded-xl bg-slate-950/60 p-2.5 space-y-1.5">
            <div className="flex items-center gap-1.5 text-[11px] font-bold text-sky-300">
              <Snowflake className="h-3.5 w-3.5" />
              Top 8 in Raffreddamento
            </div>
            <div className="flex flex-wrap gap-1.5">
              {heatmap.coldest.map((c) => (
                <button
                  key={c.number}
                  type="button"
                  onClick={() => setSelectedCellNum(c.number)}
                  className="inline-flex items-center gap-1 rounded-lg bg-slate-900 px-2 py-1 text-[11px] font-bold text-sky-200 ring-1 ring-sky-500/30"
                >
                  <span>{String(c.number).padStart(2, "0")}</span>
                  <span className="text-[10px] text-sky-300">{c.deltaPct}%</span>
                </button>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* Last 30 Draws Trend */}
      <section className="rounded-2xl border border-white/10 bg-slate-900/75 p-3.5 space-y-3">
        <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-emerald-300">
          <Activity className="h-4 w-4" />
          Andamento Ultimi {trend.points.length} Concorsi
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
          <div className="rounded-xl bg-slate-950/70 p-2.5">
            <div className="text-[10px] text-slate-400">Somma Media</div>
            <div className="text-sm font-extrabold text-white">{trend.avgSum}</div>
            <div className="text-[10px] text-slate-500">Teorica: 273,0</div>
          </div>
          <div className="rounded-xl bg-slate-950/70 p-2.5">
            <div className="text-[10px] text-slate-400">Pari Medi</div>
            <div className="text-sm font-extrabold text-white">{trend.avgEven}/6</div>
            <div className="text-[10px] text-slate-500">Teorica: 3,00</div>
          </div>
          <div className="rounded-xl bg-slate-950/70 p-2.5">
            <div className="text-[10px] text-slate-400">Bassi (1–45) Medi</div>
            <div className="text-sm font-extrabold text-white">{trend.avgLow}/6</div>
            <div className="text-[10px] text-slate-500">Teorica: 3,00</div>
          </div>
          <div className="rounded-xl bg-slate-950/70 p-2.5">
            <div className="text-[10px] text-slate-400">Coppie Consecutive</div>
            <div className="text-sm font-extrabold text-white">{trend.avgConsecPairs}</div>
            <div className="text-[10px] text-slate-500">Teorica: 0,33</div>
          </div>
        </div>

        <div>
          <div className="flex items-center justify-between text-[10px] text-slate-400 mb-1.5">
            <span>Somma per concorso (dal più vecchio a sx al più recente a dx)</span>
            <span>Fascia centrale: 185–360</span>
          </div>
          <div className="flex items-end gap-1 h-24 rounded-xl bg-slate-950/70 p-2">
            {trend.points.map((pt) => {
              const heightPct = Math.max(10, Math.min(100, Math.round((pt.sum / 450) * 100)));
              const inCore = pt.sum >= 185 && pt.sum <= 360;
              return (
                <div
                  key={pt.dateIso}
                  className="flex-1 h-full flex items-end"
                  title={`${pt.dateDisplay}: Somma ${pt.sum} • Pari ${pt.evenCount} • Bassi ${pt.lowCount}`}
                >
                  <div
                    className={`w-full rounded-t ${inCore ? "bg-emerald-400" : "bg-amber-400"}`}
                    style={{ height: `${heightPct}%` }}
                  />
                </div>
              );
            })}
          </div>
        </div>
      </section>
    </div>
  );
}

interface RecordsAndBonusPanelProps {
  index: HistoricalIndex;
  onExploreNumbers: (nums: number[]) => void;
}

export function RecordsAndBonusPanel({ index, onExploreNumbers }: RecordsAndBonusPanelProps) {
  const tensionAndTriples = useMemo(
    () => computeTensionAndTriples(index.draws),
    [index.draws]
  );
  const posAndBonus = useMemo(
    () => computePositionAndBonusStats(index.draws),
    [index.draws]
  );
  const maxDecCount = Math.max(1, ...index.decinaDistribution);

  return (
    <div className="space-y-4">
      {/* Tension Index */}
      <section className="rounded-2xl border border-white/10 bg-slate-900/75 p-3.5 space-y-3">
        <div>
          <h3 className="text-xs font-bold uppercase tracking-wider text-amber-300 flex items-center gap-1.5">
            <Gauge className="h-4 w-4" />
            Indice di Tensione Ritardatari (Attuale / Record Storico)
          </h3>
          <p className="text-[11px] text-slate-400 mt-0.5">
            Confronta il ritardo attuale di ogni numero con il suo massimo ritardo mai toccato in 20 anni.
          </p>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          {tensionAndTriples.topTension.map((item) => (
            <button
              key={item.number}
              type="button"
              onClick={() => onExploreNumbers([item.number])}
              className="flex items-center gap-3 rounded-xl bg-slate-950/70 p-2.5 text-left ring-1 ring-white/10 hover:ring-amber-400/50"
            >
              <NumberBall value={item.number} size="sm" />
              <div className="flex-1 min-w-0">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-bold text-white">
                    {item.currentDelay} / {item.maxHistoricalDelay} conc.
                  </span>
                  <span className="font-extrabold text-amber-300">{item.tensionPct}%</span>
                </div>
                <div className="mt-1 h-1.5 w-full rounded-full bg-slate-800 overflow-hidden">
                  <div
                    className={`h-full rounded-full ${
                      item.tensionPct >= 80 ? "bg-rose-400" : "bg-amber-400"
                    }`}
                    style={{ width: `${item.tensionPct}%` }}
                  />
                </div>
              </div>
            </button>
          ))}
        </div>
      </section>

      {/* Top Triples */}
      <section className="rounded-2xl border border-white/10 bg-slate-900/75 p-3.5 space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-xs font-bold uppercase tracking-wider text-emerald-300 flex items-center gap-1.5">
            <Layers className="h-4 w-4" />
            Top 12 Terni Storici (3 numeri insieme)
          </h3>
          <span className="text-[10px] text-slate-400">Tocca per cercare</span>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
          {tensionAndTriples.topTriples.map((t) => (
            <button
              key={t.numbers.join("-")}
              type="button"
              onClick={() => onExploreNumbers(t.numbers)}
              className="flex items-center justify-between gap-2 rounded-xl bg-slate-950/70 px-3 py-2 text-left ring-1 ring-white/10 hover:ring-emerald-400/50"
            >
              <div className="flex items-center gap-1">
                {t.numbers.map((n) => (
                  <NumberBall key={n} value={n} size="sm" />
                ))}
              </div>
              <div className="text-right">
                <div className="text-xs font-extrabold text-emerald-300">{t.count}x</div>
                <div className="text-[10px] text-slate-400">{t.lastDateDisplay ?? "-"}</div>
              </div>
            </button>
          ))}
        </div>
      </section>

      {/* Positions N1..N6 */}
      <section className="rounded-2xl border border-white/10 bg-slate-900/75 p-3.5 space-y-2.5">
        <h3 className="text-xs font-bold uppercase tracking-wider text-sky-300">
          Analisi per Posizione Ordinata (N1 → N6)
        </h3>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
          {posAndBonus.positions.map((pos) => (
            <div key={pos.slotLabel} className="rounded-xl bg-slate-950/70 p-3 space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="font-extrabold text-sky-300">{pos.slotLabel}</span>
                <span className="text-[11px] text-slate-400">
                  Mediana <strong className="text-white">{pos.median}</strong> • Range {pos.min}–{pos.max}
                </span>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {pos.topNumbers.map((top) => (
                  <span
                    key={top.number}
                    className="inline-flex items-center gap-1 rounded-lg bg-slate-900 px-2 py-1 text-[11px] font-bold text-slate-200 ring-1 ring-white/10"
                  >
                    <span>{String(top.number).padStart(2, "0")}</span>
                    <span className="text-[10px] text-slate-400">{top.count}x</span>
                  </span>
                ))}
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Jolly & SuperStar Dedicated Stats */}
      <section className="rounded-2xl border border-white/10 bg-slate-900/75 p-3.5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-xs font-bold uppercase tracking-wider text-amber-300 flex items-center gap-1.5">
            <Star className="h-4 w-4" />
            Statistiche Dedicate Jolly & SuperStar
          </h3>
          <span className="text-[11px] text-slate-400">
            SuperStar uscito anche in sestina: {posAndBonus.superStarOverlapWithMainCount} volte
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          <div className="rounded-xl bg-slate-950/65 p-3 space-y-2">
            <div className="text-[11px] font-bold text-sky-300">Jolly — Più Frequenti & Più Ritardatari</div>
            <div className="flex flex-wrap gap-1.5">
              {posAndBonus.jollyTopFrequent.map((j) => (
                <div key={`jf-${j.number}`} className="flex items-center gap-1 rounded-lg bg-slate-900 px-1.5 py-1">
                  <NumberBall value={j.number} size="sm" variant="jolly" />
                  <span className="text-[10px] font-bold text-slate-300">{j.count}x</span>
                </div>
              ))}
            </div>
            <div className="flex flex-wrap gap-1.5 pt-1 border-t border-white/5">
              {posAndBonus.jollyTopOverdue.slice(0, 4).map((j) => (
                <span key={`jd-${j.number}`} className="text-[11px] text-sky-200 bg-sky-950/60 px-2 py-0.5 rounded-lg">
                  #{String(j.number).padStart(2, "0")} rit. {j.delay}
                </span>
              ))}
            </div>
          </div>

          <div className="rounded-xl bg-slate-950/65 p-3 space-y-2">
            <div className="text-[11px] font-bold text-amber-300">SuperStar — Più Frequenti & Più Ritardatari</div>
            <div className="flex flex-wrap gap-1.5">
              {posAndBonus.superStarTopFrequent.map((s) => (
                <div key={`sf-${s.number}`} className="flex items-center gap-1 rounded-lg bg-slate-900 px-1.5 py-1">
                  <NumberBall value={s.number} size="sm" variant="superstar" />
                  <span className="text-[10px] font-bold text-slate-300">{s.count}x</span>
                </div>
              ))}
            </div>
            <div className="flex flex-wrap gap-1.5 pt-1 border-t border-white/5">
              {posAndBonus.superStarTopOverdue.slice(0, 4).map((s) => (
                <span key={`sd-${s.number}`} className="text-[11px] text-amber-200 bg-amber-950/50 px-2 py-0.5 rounded-lg">
                  #{String(s.number).padStart(2, "0")} rit. {s.delay}
                </span>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* Classic Top 12 Frequent / Overdue & Decine */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        <section className="rounded-2xl border border-white/10 bg-slate-900/75 p-3.5 space-y-2.5">
          <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-emerald-300">
            <TrendingUp className="h-4 w-4" />
            Top 12 Frequenti (Storico)
          </div>
          <div className="grid grid-cols-3 sm:grid-cols-4 gap-2">
            {index.topFrequent.slice(0, 12).map((item) => (
              <button
                key={item.number}
                type="button"
                onClick={() => onExploreNumbers([item.number])}
                className="flex items-center justify-between rounded-xl bg-slate-950/60 px-2 py-1.5"
              >
                <NumberBall value={item.number} size="sm" />
                <span className="text-[11px] font-bold text-slate-300 tabular-nums">
                  {item.frequency}x
                </span>
              </button>
            ))}
          </div>
        </section>

        <section className="rounded-2xl border border-white/10 bg-slate-900/75 p-3.5 space-y-2.5">
          <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-amber-300">
            <TrendingDown className="h-4 w-4" />
            Top 12 Ritardatari Attuali
          </div>
          <div className="grid grid-cols-3 sm:grid-cols-4 gap-2">
            {index.topOverdue.slice(0, 12).map((item) => (
              <button
                key={item.number}
                type="button"
                onClick={() => onExploreNumbers([item.number])}
                className="flex items-center justify-between rounded-xl bg-slate-950/60 px-2 py-1.5"
              >
                <NumberBall value={item.number} size="sm" />
                <span className="text-[11px] font-bold text-amber-300 tabular-nums">
                  {item.currentDelay - 1}
                </span>
              </button>
            ))}
          </div>
        </section>
      </div>

      <section className="rounded-2xl border border-white/10 bg-slate-900/75 p-3.5 space-y-2.5">
        <h3 className="text-xs font-bold uppercase tracking-wider text-slate-400">
          Distribuzione Storica per Decina
        </h3>
        <div className="grid grid-cols-9 gap-1.5 items-end h-28 pt-2">
          {index.decinaDistribution.map((cnt, idx) => {
            const pct = Math.round((cnt / maxDecCount) * 100);
            return (
              <div key={DECINA_LABELS[idx]} className="flex flex-col items-center gap-1 h-full justify-end">
                <div className="w-full flex-1 flex items-end">
                  <div
                    className="w-full rounded-t-md bg-gradient-to-t from-emerald-600 to-emerald-400"
                    style={{ height: `${Math.max(12, pct)}%` }}
                    title={`${DECINA_LABELS[idx]}: ${cnt}`}
                  />
                </div>
                <span className="text-[9px] font-semibold text-slate-400 whitespace-nowrap">
                  {DECINA_LABELS[idx]}
                </span>
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}
