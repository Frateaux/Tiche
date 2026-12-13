import { useMemo, useState } from "react";
import { Award, Calendar, Trash2 } from "lucide-react";
import { checkPlayBatchWinnings } from "../engine/prizeChecker";
import { PROFILE_META } from "../engine/rules";
import type { DrawRecord, GenerationStrategy, SavedPlayBatch } from "../engine/types";
import { NumberBall } from "./NumberBall";

const STRATEGY_DISPLAY: Record<GenerationStrategy, string> = {
  smart: "Tiche Smart",
  uniform: "Casuale Pura",
  frequent: "Frequenti",
  overdue: "Ritardatari",
  mixed: "Mix",
};

interface PlaysHistoryViewProps {
  plays: SavedPlayBatch[];
  draws: DrawRecord[];
  onDeletePlay: (id: string) => Promise<void>;
}

export function PlaysHistoryView({ plays, draws, onDeletePlay }: PlaysHistoryViewProps) {
  const [onlyWins, setOnlyWins] = useState(false);

  const enriched = useMemo(() => {
    return plays.map((batch) => ({
      batch,
      wins: checkPlayBatchWinnings(batch, draws),
    }));
  }, [plays, draws]);

  const filtered = onlyWins ? enriched.filter((e) => e.wins.length > 0) : enriched;
  const totalWinsCount = enriched.reduce((acc, item) => acc + item.wins.length, 0);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-white/10 bg-slate-900/75 p-3.5">
        <div>
          <h2 className="text-sm font-bold text-white">Storico Giocate & Verifica Vincite</h2>
          <p className="text-xs text-slate-400">
            {plays.length} blocchi salvati • {totalWinsCount} riscontri premi rilevati
          </p>
        </div>
        <button
          type="button"
          onClick={() => setOnlyWins(!onlyWins)}
          className={`min-h-[40px] inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-bold ring-1 transition ${
            onlyWins
              ? "bg-emerald-500/20 text-emerald-300 ring-emerald-400"
              : "bg-slate-800 text-slate-300 ring-white/10"
          }`}
        >
          <Award className="h-4 w-4" />
          Solo Vincite
        </button>
      </div>

      {filtered.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-white/15 bg-slate-900/40 p-8 text-center">
          <p className="text-sm font-semibold text-slate-300">
            {onlyWins
              ? "Nessuna vincita rilevata finora sulle giocate salvate."
              : "Nessuna giocata salvata."}
          </p>
          <p className="mt-1 text-xs text-slate-400">
            Genera le sestine nella scheda Genera e premi "Salva Giocata" per monitorare i punti automaticamente alle nuove estrazioni.
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {filtered.map(({ batch, wins }) => {
            const bestWinByLine = new Map<number, { matched: Set<number>; matchedSS: boolean; label: string }>();
            for (const w of wins) {
              const prev = bestWinByLine.get(w.lineIndex);
              if (!prev || w.matchedNumbers.length > prev.matched.size) {
                bestWinByLine.set(w.lineIndex, {
                  matched: new Set(w.matchedNumbers),
                  matchedSS: w.matchedSuperStar,
                  label: `${w.category} (${w.drawDateDisplay})`,
                });
              }
            }

            const profileLabel =
              batch.profileId === "custom" ? "Personalizzato" : PROFILE_META[batch.profileId].label;

            return (
              <article
                key={batch.id}
                className="rounded-2xl border border-white/10 bg-slate-900/80 p-3.5 space-y-3"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-2 text-xs font-bold text-slate-200">
                      <Calendar className="h-3.5 w-3.5 text-amber-300" />
                      {new Date(batch.createdAt).toLocaleString("it-IT", {
                        day: "2-digit",
                        month: "2-digit",
                        year: "numeric",
                        hour: "2-digit",
                        minute: "2-digit",
                      })}
                    </div>
                    <p className="text-[11px] text-slate-400 mt-0.5">
                      {batch.lines.length} sestine • Profilo {profileLabel} •{" "}
                      {STRATEGY_DISPLAY[batch.strategy] ?? batch.strategy}
                      {batch.coverageMode === "disjoint" ? " • Copertura Massima" : ""}
                    </p>
                  </div>

                  <button
                    type="button"
                    onClick={() => onDeletePlay(batch.id)}
                    aria-label="Elimina giocata"
                    className="min-h-[38px] min-w-[38px] inline-flex items-center justify-center rounded-xl bg-slate-800 text-slate-400 hover:text-rose-400 ring-1 ring-white/10"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>

                {wins.length > 0 && (
                  <div className="rounded-xl bg-emerald-500/15 border border-emerald-400/40 px-3 py-2 text-xs text-emerald-200 font-semibold">
                    Vincite rilevate: {wins.map((w) => `Sestina #${w.lineIndex + 1} → ${w.category} (${w.drawDateDisplay})`).join(" • ")}
                  </div>
                )}

                <div className="space-y-2">
                  {batch.lines.map((line, idx) => {
                    const hit = bestWinByLine.get(idx);
                    return (
                      <div
                        key={`${batch.id}-${idx}`}
                        className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-slate-950/60 px-2.5 py-2"
                      >
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="text-[11px] font-bold text-slate-500 w-6">
                            #{idx + 1}
                          </span>
                          {line.numbers.map((n) => (
                            <NumberBall
                              key={n}
                              value={n}
                              size="sm"
                              variant={hit?.matched.has(n) ? "matched" : "default"}
                            />
                          ))}
                          {line.superStar !== null && (
                            <NumberBall
                              value={line.superStar}
                              size="sm"
                              variant={hit?.matchedSS ? "matched" : "superstar"}
                            />
                          )}
                        </div>
                        {hit && (
                          <span className="text-[11px] font-bold text-emerald-300">
                            {hit.label}
                          </span>
                        )}
                      </div>
                    );
                  })}
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
