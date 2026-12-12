import { useMemo, useState } from "react";
import { PlusCircle, RefreshCw, Search, TrendingDown, TrendingUp, X } from "lucide-react";
import {
  parseNumbersQuery,
  searchDrawsByNumbers,
  type ArchiveMatchMode,
} from "../engine/archiveSearch";
import type { HistoricalIndex } from "../engine/historicalIndex";
import type { DrawRecord } from "../engine/types";
import { NumberBall } from "./NumberBall";

interface StatsArchiveViewProps {
  index: HistoricalIndex;
  syncRecommended: boolean;
  syncing: boolean;
  syncMessage: string | null;
  onSyncNow: () => Promise<void>;
  onAddManualDraw: (draw: DrawRecord) => Promise<void>;
}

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

export function StatsArchiveView({
  index,
  syncRecommended,
  syncing,
  syncMessage,
  onSyncNow,
  onAddManualDraw,
}: StatsArchiveViewProps) {
  const [queryText, setQueryText] = useState("");
  const [matchMode, setMatchMode] = useState<ArchiveMatchMode>("all");
  const [minMatches, setMinMatches] = useState(2);
  const [includeBonus, setIncludeBonus] = useState(false);
  const [yearFilter, setYearFilter] = useState("all");
  const [limit, setLimit] = useState(20);
  const [showManualForm, setShowManualForm] = useState(false);
  const [manualDate, setManualDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [manualNumsText, setManualNumsText] = useState("");
  const [manualJolly, setManualJolly] = useState("");
  const [manualSuperStar, setManualSuperStar] = useState("");
  const [manualError, setManualError] = useState<string | null>(null);
  const [manualSuccess, setManualSuccess] = useState<string | null>(null);

  const handleManualSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setManualError(null);
    setManualSuccess(null);

    if (!/^\d{4}-\d{2}-\d{2}$/.test(manualDate)) {
      setManualError("Seleziona una data valida.");
      return;
    }
    const rawParts = manualNumsText
      .trim()
      .split(/[\s,;.\-/]+/)
      .filter(Boolean)
      .map(Number);

    if (
      rawParts.length !== 6 ||
      rawParts.some((n) => !Number.isInteger(n) || n < 1 || n > 90) ||
      new Set(rawParts).size !== 6
    ) {
      setManualError("Inserisci esattamente 6 numeri diversi compresi tra 1 e 90 (es. 3 27 37 61 62 67).");
      return;
    }

    const parsedJolly = manualJolly.trim() ? Number(manualJolly.trim()) : null;
    if (
      parsedJolly !== null &&
      (!Number.isInteger(parsedJolly) || parsedJolly < 1 || parsedJolly > 90)
    ) {
      setManualError("Il numero Jolly deve essere compreso tra 1 e 90.");
      return;
    }

    const parsedSS = manualSuperStar.trim() ? Number(manualSuperStar.trim()) : null;
    if (parsedSS !== null && (!Number.isInteger(parsedSS) || parsedSS < 1 || parsedSS > 90)) {
      setManualError("Il numero SuperStar deve essere compreso tra 1 e 90.");
      return;
    }

    const [y, m, d] = manualDate.split("-");
    const sortedNums = [...rawParts].sort((a, b) => a - b);
    await onAddManualDraw({
      dateIso: manualDate,
      dateDisplay: `${d}/${m}/${y}`,
      concorso: null,
      numbers: sortedNums,
      jolly: parsedJolly,
      superStar: parsedSS,
      source: "firestore",
    });
    setManualNumsText("");
    setManualJolly("");
    setManualSuperStar("");
    setShowManualForm(false);
    setManualSuccess(`Estrazione del ${d}/${m}/${y} salvata nell'archivio.`);
  };

  const availableYears = useMemo(() => {
    const years = new Set<string>();
    for (const d of index.draws) {
      years.add(d.dateIso.slice(0, 4));
    }
    return Array.from(years).sort((a, b) => b.localeCompare(a));
  }, [index.draws]);

  const parsedQuery = useMemo(() => parseNumbersQuery(queryText), [queryText]);

  const searchResult = useMemo(
    () =>
      searchDrawsByNumbers(index.draws, {
        numbers: parsedQuery.numbers,
        matchMode,
        minMatches,
        includeJollyAndSuperStar: includeBonus,
        yearFilter,
      }),
    [index.draws, parsedQuery.numbers, matchMode, minMatches, includeBonus, yearFilter]
  );

  const visibleHits = useMemo(() => searchResult.matches.slice(0, limit), [searchResult.matches, limit]);

  const maxDecCount = Math.max(1, ...index.decinaDistribution);

  return (
    <div className="space-y-4">
      {/* Sync Header Card */}
      <section className="rounded-2xl border border-white/10 bg-slate-900/75 p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-bold text-white">Archivio Storico Estrazioni</h2>
            <p className="text-xs text-slate-400">
              {index.totalDraws.toLocaleString("it-IT")} concorsi • Ultimo:{" "}
              <strong className="text-slate-200">{index.latestDraw?.dateDisplay ?? "N/D"}</strong>
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={syncing}
              onClick={onSyncNow}
              className={`min-h-[44px] inline-flex items-center gap-2 rounded-xl px-3.5 py-2 text-xs font-bold transition ${
                syncRecommended
                  ? "bg-amber-400 text-slate-950 shadow-md shadow-amber-500/20"
                  : "bg-emerald-500/20 text-emerald-200 ring-1 ring-emerald-400/40"
              }`}
            >
              <RefreshCw className={`h-4 w-4 ${syncing ? "animate-spin" : ""}`} />
              {syncing ? "Sincronizzo..." : "Aggiorna Archivio"}
            </button>
            <button
              type="button"
              onClick={() => {
                setShowManualForm((v) => !v);
                setManualError(null);
              }}
              className="min-h-[44px] inline-flex items-center gap-1.5 rounded-xl bg-slate-800 px-3 py-2 text-xs font-bold text-slate-200 ring-1 ring-white/10"
            >
              <PlusCircle className="h-4 w-4 text-emerald-400" />
              {showManualForm ? "Chiudi" : "Inserisci Estrazione"}
            </button>
          </div>
        </div>
        {syncMessage && (
          <p className="rounded-xl bg-slate-950/70 px-3 py-2 text-xs text-slate-200">
            {syncMessage}
          </p>
        )}
        {manualSuccess && (
          <p className="rounded-xl bg-emerald-500/15 border border-emerald-400/35 px-3 py-2 text-xs text-emerald-200">
            {manualSuccess}
          </p>
        )}

        {showManualForm && (
          <form onSubmit={handleManualSubmit} className="space-y-2.5 pt-2 border-t border-white/10">
            <p className="text-xs font-bold text-slate-200">
              Inserimento manuale rapido (salvato su questo dispositivo e su Cloud Firestore)
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-4 gap-2">
              <input
                type="date"
                value={manualDate}
                onChange={(e) => setManualDate(e.target.value)}
                className="min-h-[42px] rounded-xl bg-slate-950 px-3 text-xs text-white ring-1 ring-white/15"
              />
              <input
                type="text"
                value={manualNumsText}
                onChange={(e) => setManualNumsText(e.target.value)}
                placeholder="6 numeri (es. 3 27 37 61 62 67)"
                className="sm:col-span-3 min-h-[42px] rounded-xl bg-slate-950 px-3 text-xs text-white ring-1 ring-white/15"
              />
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
              <input
                type="number"
                min={1}
                max={90}
                value={manualJolly}
                onChange={(e) => setManualJolly(e.target.value)}
                placeholder="Jolly (opz.)"
                className="min-h-[42px] rounded-xl bg-slate-950 px-3 text-xs text-white ring-1 ring-white/15"
              />
              <input
                type="number"
                min={1}
                max={90}
                value={manualSuperStar}
                onChange={(e) => setManualSuperStar(e.target.value)}
                placeholder="SuperStar (opz.)"
                className="min-h-[42px] rounded-xl bg-slate-950 px-3 text-xs text-white ring-1 ring-white/15"
              />
              <button
                type="submit"
                className="col-span-2 sm:col-span-1 min-h-[42px] rounded-xl bg-emerald-500 px-4 text-xs font-extrabold text-slate-950"
              >
                Salva Concorso
              </button>
            </div>
            {manualError && <p className="text-xs text-rose-300">{manualError}</p>}
          </form>
        )}
      </section>

      {/* Top Frequent & Overdue */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        <section className="rounded-2xl border border-white/10 bg-slate-900/75 p-3.5 space-y-2.5">
          <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-emerald-300">
            <TrendingUp className="h-4 w-4" />
            Top 12 Frequenti (Storico)
          </div>
          <div className="grid grid-cols-3 sm:grid-cols-4 gap-2">
            {index.topFrequent.slice(0, 12).map((item) => (
              <div
                key={item.number}
                className="flex items-center justify-between rounded-xl bg-slate-950/60 px-2 py-1.5"
              >
                <NumberBall value={item.number} size="sm" />
                <span className="text-[11px] font-bold text-slate-300 tabular-nums">
                  {item.frequency}x
                </span>
              </div>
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
              <div
                key={item.number}
                className="flex items-center justify-between rounded-xl bg-slate-950/60 px-2 py-1.5"
              >
                <NumberBall value={item.number} size="sm" />
                <span className="text-[11px] font-bold text-amber-300 tabular-nums">
                  {item.currentDelay - 1}
                </span>
              </div>
            ))}
          </div>
        </section>
      </div>

      {/* Decine Distribution */}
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

      {/* Search & Recent Draws List */}
      <section className="rounded-2xl border border-white/10 bg-slate-900/75 p-3.5 space-y-3">
        <div className="flex flex-col sm:flex-row gap-2">
          <div className="relative flex-1">
            <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              inputMode="text"
              value={queryText}
              onChange={(e) => {
                setQueryText(e.target.value);
                setLimit(20);
              }}
              placeholder="Cerca 1–6 numeri (es. 23 oppure 3 37 67)..."
              className="w-full min-h-[44px] rounded-xl bg-slate-950/80 pl-9 pr-9 text-sm text-slate-100 placeholder:text-slate-500 ring-1 ring-white/10 focus:outline-none focus:ring-emerald-400"
            />
            {queryText && (
              <button
                type="button"
                onClick={() => {
                  setQueryText("");
                  setLimit(20);
                }}
                aria-label="Pulisci ricerca"
                className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-lg p-1 text-slate-400 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            )}
          </div>

          <select
            aria-label="Filtra per anno"
            value={yearFilter}
            onChange={(e) => {
              setYearFilter(e.target.value);
              setLimit(20);
            }}
            className="min-h-[44px] rounded-xl bg-slate-950/80 px-3 text-xs font-bold text-slate-200 ring-1 ring-white/10 focus:outline-none focus:ring-emerald-400"
          >
            <option value="all">Tutti gli anni</option>
            {availableYears.map((yr) => (
              <option key={yr} value={yr}>
                Anno {yr}
              </option>
            ))}
          </select>
        </div>

        {/* Parsed Numbers Preview + Combination Controls */}
        {(parsedQuery.numbers.length > 0 || parsedQuery.invalidTokens.length > 0) && (
          <div className="space-y-2.5 rounded-xl bg-slate-950/55 p-3 ring-1 ring-white/5">
            {parsedQuery.numbers.length > 0 && (
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-[11px] font-semibold text-slate-400 mr-1">
                  Numeri cercati:
                </span>
                {parsedQuery.numbers.map((n) => (
                  <NumberBall key={n} value={n} size="sm" variant="matched" />
                ))}
              </div>
            )}

            {parsedQuery.invalidTokens.length > 0 && (
              <p className="text-[11px] text-amber-300">
                Valori ignorati (inserisci solo numeri 1–90): {parsedQuery.invalidTokens.join(", ")}
              </p>
            )}
            {parsedQuery.truncated && (
              <p className="text-[11px] text-amber-300">
                Puoi cercare al massimo 6 numeri per combinazione.
              </p>
            )}

            <div className="flex flex-wrap items-center gap-2">
              {parsedQuery.numbers.length >= 2 && (
                <>
                  <button
                    type="button"
                    onClick={() => setMatchMode("all")}
                    className={`min-h-[34px] rounded-lg px-2.5 text-[11px] font-bold transition ${
                      matchMode === "all"
                        ? "bg-emerald-500 text-slate-950"
                        : "bg-slate-800 text-slate-300 ring-1 ring-white/10"
                    }`}
                  >
                    Tutti insieme ({parsedQuery.numbers.length}/{parsedQuery.numbers.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setMatchMode("atLeast");
                      if (minMatches > parsedQuery.numbers.length) {
                        setMinMatches(Math.min(2, parsedQuery.numbers.length));
                      }
                    }}
                    className={`min-h-[34px] rounded-lg px-2.5 text-[11px] font-bold transition ${
                      matchMode === "atLeast"
                        ? "bg-emerald-500 text-slate-950"
                        : "bg-slate-800 text-slate-300 ring-1 ring-white/10"
                    }`}
                  >
                    Almeno {Math.min(minMatches, parsedQuery.numbers.length)} trovati
                  </button>
                  {matchMode === "atLeast" && parsedQuery.numbers.length >= 3 && (
                    <div className="flex items-center gap-1">
                      {[2, 3, 4, 5]
                        .filter((k) => k <= parsedQuery.numbers.length)
                        .map((k) => (
                          <button
                            key={k}
                            type="button"
                            onClick={() => setMinMatches(k)}
                            className={`h-8 w-8 rounded-lg text-[11px] font-extrabold ${
                              minMatches === k
                                ? "bg-amber-400 text-slate-950"
                                : "bg-slate-800 text-slate-300 ring-1 ring-white/10"
                            }`}
                          >
                            {k}
                          </button>
                        ))}
                    </div>
                  )}
                </>
              )}

              <button
                type="button"
                onClick={() => setIncludeBonus((v) => !v)}
                className={`min-h-[34px] rounded-lg px-2.5 text-[11px] font-bold ring-1 transition ${
                  includeBonus
                    ? "bg-amber-400/20 text-amber-200 ring-amber-400/50"
                    : "bg-slate-800 text-slate-300 ring-white/10"
                }`}
              >
                {includeBonus ? "Inclusi Jolly & SuperStar" : "Solo 6 estratti"}
              </button>
            </div>

            {parsedQuery.numbers.length > 0 && (
              <p className="text-xs text-slate-300">
                {searchResult.totalFound === 0 ? (
                  <span>
                    Nessuna estrazione trovata per questa ricerca
                    {searchResult.bestMatchCount > 0
                      ? ` (massimo storico raggiunto: ${searchResult.bestMatchCount}/${parsedQuery.numbers.length})`
                      : ""}.
                  </span>
                ) : (
                  <span>
                    Trovate <strong className="text-emerald-300">{searchResult.totalFound}</strong>{" "}
                    {searchResult.totalFound === 1 ? "estrazione" : "estrazioni"}
                    {parsedQuery.numbers.length >= 2 &&
                      ` • Miglior riscontro: ${searchResult.bestMatchCount}/${parsedQuery.numbers.length}`}
                  </span>
                )}
              </p>
            )}
          </div>
        )}

        <div className="space-y-2">
          {visibleHits.map((hit) => {
            const d = hit.draw;
            const matchedSet = new Set(hit.matchedMain);
            return (
              <div
                key={d.dateIso}
                className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 rounded-xl bg-slate-950/65 p-2.5"
              >
                <div className="flex items-center gap-2 text-xs text-slate-300 font-semibold">
                  <span>{d.dateDisplay}</span>
                  {d.concorso && <span className="text-slate-500">#{d.concorso}</span>}
                  {parsedQuery.numbers.length >= 2 && hit.totalMatched > 0 && (
                    <span className="rounded-full bg-emerald-500/20 px-2 py-0.5 text-[10px] font-extrabold text-emerald-300 ring-1 ring-emerald-500/40">
                      {hit.totalMatched}/{parsedQuery.numbers.length}
                    </span>
                  )}
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  {d.numbers.map((n) => (
                    <NumberBall
                      key={n}
                      value={n}
                      size="sm"
                      variant={matchedSet.has(n) ? "matched" : "default"}
                    />
                  ))}
                  {d.jolly !== null && (
                    <NumberBall
                      value={d.jolly}
                      size="sm"
                      variant={hit.matchedJolly ? "matched" : "jolly"}
                    />
                  )}
                  {d.superStar !== null && (
                    <NumberBall
                      value={d.superStar}
                      size="sm"
                      variant={hit.matchedSuperStar ? "matched" : "superstar"}
                    />
                  )}
                </div>
              </div>
            );
          })}
        </div>

        {limit < searchResult.totalFound && (
          <button
            type="button"
            onClick={() => setLimit((prev) => prev + 30)}
            className="w-full min-h-[42px] rounded-xl bg-slate-800 text-xs font-bold text-slate-200 ring-1 ring-white/10"
          >
            Mostra altre estrazioni ({searchResult.totalFound - limit} rimanenti)
          </button>
        )}
      </section>
    </div>
  );
}
