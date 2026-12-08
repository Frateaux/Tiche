import type { DrawRecord, LinePrizeMatch, SavedPlayBatch, WinCategory } from "./types";

function resolveWinCategory(
  mainMatches: number,
  matchedJolly: boolean,
  matchedSuperStar: boolean
): { category: WinCategory; isPrizeWin: boolean } {
  let base: "0" | "1" | "2" | "3" | "4" | "5" | "5+1" | "6";
  if (mainMatches === 6) base = "6";
  else if (mainMatches === 5 && matchedJolly) base = "5+1";
  else base = String(mainMatches) as "0" | "1" | "2" | "3" | "4" | "5";

  const category = (matchedSuperStar ? `${base}+SS` : base) as WinCategory;
  // Official SuperEnalotto prize tiers: >= 2 main numbers, OR 0+SS / 1+SS / 2+SS...
  const isPrizeWin = mainMatches >= 2 || matchedSuperStar;
  return { category, isPrizeWin };
}

/**
 * Checks a single 6-number line (+ optional SuperStar) against one draw record.
 */
export function evaluateLineAgainstDraw(
  lineNumbers: number[],
  lineSuperStar: number | null,
  draw: DrawRecord,
  lineIndex: number
): LinePrizeMatch {
  const drawSet = new Set(draw.numbers);
  const matchedNumbers = lineNumbers.filter((n) => drawSet.has(n));
  const matchedJolly = draw.jolly !== null && lineNumbers.includes(draw.jolly);
  const matchedSuperStar =
    lineSuperStar !== null && draw.superStar !== null && lineSuperStar === draw.superStar;

  const { category, isPrizeWin } = resolveWinCategory(
    matchedNumbers.length,
    matchedJolly,
    matchedSuperStar
  );

  return {
    lineIndex,
    drawDateIso: draw.dateIso,
    drawDateDisplay: draw.dateDisplay,
    matchedNumbers,
    matchedJolly,
    matchedSuperStar,
    category,
    isPrizeWin,
  };
}

/**
 * Evaluates all lines in a saved play batch against draws occurring on or after its creation date.
 */
export function checkPlayBatchWinnings(
  batch: SavedPlayBatch,
  draws: DrawRecord[]
): LinePrizeMatch[] {
  const createdDateIso = batch.createdAt.slice(0, 10);
  const relevantDraws = draws.filter((d) => d.dateIso >= createdDateIso);
  const matches: LinePrizeMatch[] = [];

  for (const draw of relevantDraws) {
    for (let idx = 0; idx < batch.lines.length; idx += 1) {
      const line = batch.lines[idx];
      const res = evaluateLineAgainstDraw(line.numbers, line.superStar, draw, idx);
      if (res.isPrizeWin) {
        matches.push(res);
      }
    }
  }

  return matches.sort((a, b) => b.drawDateIso.localeCompare(a.drawDateIso) || b.matchedNumbers.length - a.matchedNumbers.length);
}
