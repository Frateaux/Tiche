import { useMemo, useState } from "react";
import { PlusCircle, RefreshCw, Search, TrendingDown, TrendingUp } from "lucide-react";
import type { HistoricalIndex } from "../engine/historicalIndex";
import type { DrawRecord } from "../engine/types";
import { NumberBall } from "./NumberBall";

interface StatsArchiveViewProps {
  index: HistoricalIndex;
  syncRecommended: boolean;
  syncing: boolean;
  syncMessage: string | null;
  vaultUnlocked: boolean;
  onSyncNow: () => Promise<void>;
  onAddManualDraw: (draw: DrawRecord) => Promise<void>;
  onOpenVaultTab: () => void;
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
  vaultUnlocked,
  onSyncNow,
  onAddManualDraw,
  onOpenVaultTab,
}: StatsArchiveViewProps) {
  const [queryText, setQueryText] = useState("");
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

  const filteredDraws = useMemo(() => {
    const q = queryText.trim();
    if (!q) return index.draws.slice(0, limit);
    const numQ = Number(q);
    const isNum = Number.isInteger(numQ) && numQ >= 1 && numQ <= 90;
    return index.draws
      .filter((d) => {
        if (d.dateDisplay.includes(q) || d.dateIso.includes(q)) return true;
        if (isNum && (d.numbers.includes(numQ) || d.jolly === numQ || d.superStar === numQ)) {
          return true;
        }
        return false;
      })
      .slice(0, 40);
  }, [index.draws, queryText, limit]);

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
            {!vaultUnlocked && (
              <button
                type="button"
                onClick={onOpenVaultTab}
                className="min-h-[44px] rounded-xl bg-slate-800 px-3 py-2 text-xs font-semibold text-amber-200 ring-1 ring-amber-400/40"
              >
                Configura Vault AI
              </button>
            )}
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
        <div className="relative">
          <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={queryText}
            onChange={(e) => setQueryText(e.target.value)}
            placeholder="Cerca per numero (es. 23) o data (es. 12/2026)..."
            className="w-full min-h-[44px] rounded-xl bg-slate-950/80 pl-9 pr-3 text-sm text-slate-100 placeholder:text-slate-500 ring-1 ring-white/10 focus:outline-none focus:ring-emerald-400"
          />
        </div>

        <div className="space-y-2">
          {filteredDraws.map((d) => (
            <div
              key={d.dateIso}
              className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 rounded-xl bg-slate-950/65 p-2.5"
            >
              <div className="flex items-center gap-2 text-xs text-slate-300 font-semibold">
                <span>{d.dateDisplay}</span>
                {d.concorso && <span className="text-slate-500">#{d.concorso}</span>}
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                {d.numbers.map((n) => (
                  <NumberBall key={n} value={n} size="sm" />
                ))}
                {d.jolly !== null && <NumberBall value={d.jolly} size="sm" variant="jolly" />}
                {d.superStar !== null && (
                  <NumberBall value={d.superStar} size="sm" variant="superstar" />
                )}
              </div>
            </div>
          ))}
        </div>

        {!queryText && limit < index.draws.length && (
          <button
            type="button"
            onClick={() => setLimit((prev) => prev + 30)}
            className="w-full min-h-[42px] rounded-xl bg-slate-800 text-xs font-bold text-slate-200 ring-1 ring-white/10"
          >
            Mostra altre estrazioni ({index.draws.length - limit} rimanenti)
          </button>
        )}
      </section>
    </div>
  );
}
