import { useMemo, useState } from "react";
import { RefreshCw, Search, TrendingDown, TrendingUp } from "lucide-react";
import type { HistoricalIndex } from "../engine/historicalIndex";
import { NumberBall } from "./NumberBall";

interface StatsArchiveViewProps {
  index: HistoricalIndex;
  syncRecommended: boolean;
  syncing: boolean;
  syncMessage: string | null;
  vaultUnlocked: boolean;
  onSyncNow: () => Promise<void>;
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
  onOpenVaultTab,
}: StatsArchiveViewProps) {
  const [queryText, setQueryText] = useState("");
  const [limit, setLimit] = useState(20);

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
          {vaultUnlocked ? (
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
              {syncing ? "Sincronizzo..." : "Aggiorna via Gemini"}
            </button>
          ) : (
            <button
              type="button"
              onClick={onOpenVaultTab}
              className="min-h-[44px] rounded-xl bg-slate-800 px-3 py-2 text-xs font-semibold text-amber-200 ring-1 ring-amber-400/40"
            >
              Sblocca Vault per Sync Live
            </button>
          )}
        </div>
        {syncMessage && (
          <p className="rounded-xl bg-slate-950/70 px-3 py-2 text-xs text-slate-200">
            {syncMessage}
          </p>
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
