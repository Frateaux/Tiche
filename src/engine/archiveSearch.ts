import type { DrawRecord } from "./types";

export type ArchiveMatchMode = "all" | "atLeast";

export interface ArchiveSearchOptions {
  numbers: number[];
  matchMode: ArchiveMatchMode;
  minMatches: number;
  includeJollyAndSuperStar: boolean;
  yearFilter: string; // "all" or "YYYY"
}

export interface ArchiveSearchHit {
  draw: DrawRecord;
  matchedMain: number[];
  matchedJolly: boolean;
  matchedSuperStar: boolean;
  totalMatched: number;
}

export interface ArchiveSearchResult {
  matches: ArchiveSearchHit[];
  totalFound: number;
  bestMatchCount: number;
}

export interface ParsedNumbersQuery {
  numbers: number[];
  invalidTokens: string[];
  truncated: boolean;
}

/**
 * Parses up to 6 unique integers (1..90) separated by spaces, commas, dashes, semicolons, or slashes.
 * Never performs substring matching against draw dates.
 */
export function parseNumbersQuery(raw: string): ParsedNumbersQuery {
  const cleaned = raw.trim();
  if (!cleaned) {
    return { numbers: [], invalidTokens: [], truncated: false };
  }

  const tokens = cleaned.split(/[\s,;.\-/]+/).filter(Boolean);
  const numbers: number[] = [];
  const seen = new Set<number>();
  const invalidTokens: string[] = [];
  let truncated = false;

  for (const token of tokens) {
    if (!/^\d+$/.test(token)) {
      invalidTokens.push(token);
      continue;
    }
    const val = Number(token);
    if (!Number.isInteger(val) || val < 1 || val > 90) {
      invalidTokens.push(token);
      continue;
    }
    if (seen.has(val)) continue;
    if (numbers.length >= 6) {
      truncated = true;
      continue;
    }
    seen.add(val);
    numbers.push(val);
  }

  return { numbers, invalidTokens, truncated };
}

/**
 * Searches historical draws by single number or 2..6 number combination, with optional year and Jolly/SuperStar filters.
 */
export function searchDrawsByNumbers(
  draws: DrawRecord[],
  options: ArchiveSearchOptions
): ArchiveSearchResult {
  const { numbers, matchMode, minMatches, includeJollyAndSuperStar, yearFilter } = options;
  const scopedDraws =
    yearFilter === "all" ? draws : draws.filter((d) => d.dateIso.startsWith(`${yearFilter}-`));

  if (numbers.length === 0) {
    return {
      matches: scopedDraws.map((draw) => ({
        draw,
        matchedMain: [],
        matchedJolly: false,
        matchedSuperStar: false,
        totalMatched: 0,
      })),
      totalFound: scopedDraws.length,
      bestMatchCount: 0,
    };
  }

  const required =
    matchMode === "all"
      ? numbers.length
      : Math.min(Math.max(1, minMatches), numbers.length);

  const hits: ArchiveSearchHit[] = [];
  let bestMatchCount = 0;

  for (const draw of scopedDraws) {
    const matchedMain = numbers.filter((n) => draw.numbers.includes(n));
    const matchedJolly =
      includeJollyAndSuperStar && draw.jolly !== null && numbers.includes(draw.jolly);
    const matchedSuperStar =
      includeJollyAndSuperStar && draw.superStar !== null && numbers.includes(draw.superStar);

    const uniqueMatched = new Set<number>(matchedMain);
    if (matchedJolly && draw.jolly !== null) uniqueMatched.add(draw.jolly);
    if (matchedSuperStar && draw.superStar !== null) uniqueMatched.add(draw.superStar);

    const totalMatched = uniqueMatched.size;
    if (totalMatched > bestMatchCount) {
      bestMatchCount = totalMatched;
    }

    if (totalMatched >= required) {
      hits.push({
        draw,
        matchedMain,
        matchedJolly,
        matchedSuperStar,
        totalMatched,
      });
    }
  }

  hits.sort((a, b) => {
    if (matchMode === "atLeast" && b.totalMatched !== a.totalMatched) {
      return b.totalMatched - a.totalMatched;
    }
    return b.draw.dateIso.localeCompare(a.draw.dateIso);
  });

  return {
    matches: hits,
    totalFound: hits.length,
    bestMatchCount,
  };
}
