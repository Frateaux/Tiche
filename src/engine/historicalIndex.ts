import type { DrawRecord } from "./types";

export const TOTAL_COMBINATIONS = 622_614_630;

/** Encodes a sorted 4-tuple (1..90) into an exact IEEE-754 safe integer (< 91^4 = 68,574,961). */
export function encode4(a: number, b: number, c: number, d: number): number {
  return ((a * 91 + b) * 91 + c) * 91 + d;
}

/** Encodes a sorted 5-tuple (1..90) into an exact IEEE-754 safe integer (< 91^5 = 6.24e9). */
export function encode5(a: number, b: number, c: number, d: number, e: number): number {
  return (((a * 91 + b) * 91 + c) * 91 + d) * 91 + e;
}

/** Encodes a sorted 6-tuple (1..90) into an exact IEEE-754 safe integer (< 91^6 = 5.68e11). */
export function encode6(a: number, b: number, c: number, d: number, e: number, f: number): number {
  return ((((a * 91 + b) * 91 + c) * 91 + d) * 91 + e) * 91 + f;
}

export interface NumberStat {
  number: number;
  frequency: number;
  currentDelay: number;
  lastDrawDateIso: string | null;
}

export interface HistoricalIndex {
  draws: DrawRecord[]; // sorted newest first
  totalDraws: number;
  latestDraw: DrawRecord | null;
  latestNumbersMask: boolean[]; // index 1..90
  recentDraws12: boolean[][]; // up to 12 most recent draws, each index 1..90
  hist6Set: Set<number>;
  ombraSet: Set<number>;
  hist5Set: Set<number>;
  hist4Set: Set<number>;
  frequencies: number[]; // index 1..90
  delays: number[]; // index 1..90 (1 = appeared in latest draw)
  superStarFrequencies: number[]; // index 1..90
  superStarDelays: number[]; // index 1..90
  topFrequent: NumberStat[];
  topOverdue: NumberStat[];
  topSuperStarOverdue: NumberStat[];
  decinaDistribution: number[]; // 9 buckets (0..8)
}

function addOmbraVariants(numbers: number[], ombraSet: Set<number>): void {
  // Linear +1 (when max < 90) & circular +1 (90 -> 1)
  if (numbers[5] < 90) {
    ombraSet.add(
      encode6(
        numbers[0] + 1,
        numbers[1] + 1,
        numbers[2] + 1,
        numbers[3] + 1,
        numbers[4] + 1,
        numbers[5] + 1
      )
    );
  }
  const plusCirc = numbers.map((n) => (n === 90 ? 1 : n + 1)).sort((x, y) => x - y);
  ombraSet.add(encode6(plusCirc[0], plusCirc[1], plusCirc[2], plusCirc[3], plusCirc[4], plusCirc[5]));

  // Linear -1 (when min > 1) & circular -1 (1 -> 90)
  if (numbers[0] > 1) {
    ombraSet.add(
      encode6(
        numbers[0] - 1,
        numbers[1] - 1,
        numbers[2] - 1,
        numbers[3] - 1,
        numbers[4] - 1,
        numbers[5] - 1
      )
    );
  }
  const minusCirc = numbers.map((n) => (n === 1 ? 90 : n - 1)).sort((x, y) => x - y);
  ombraSet.add(
    encode6(minusCirc[0], minusCirc[1], minusCirc[2], minusCirc[3], minusCirc[4], minusCirc[5])
  );
}

export function buildHistoricalIndex(rawDraws: DrawRecord[]): HistoricalIndex {
  const draws = [...rawDraws].sort((a, b) => b.dateIso.localeCompare(a.dateIso));
  const hist6Set = new Set<number>();
  const ombraSet = new Set<number>();
  const hist5Set = new Set<number>();
  const hist4Set = new Set<number>();

  const frequencies = new Array<number>(91).fill(0);
  const delays = new Array<number>(91).fill(draws.length + 1);
  const lastSeenDates = new Array<string | null>(91).fill(null);

  const superStarFrequencies = new Array<number>(91).fill(0);
  const superStarDelays = new Array<number>(91).fill(draws.length + 1);
  const decinaDistribution = new Array<number>(9).fill(0);

  for (let idx = 0; idx < draws.length; idx += 1) {
    const draw = draws[idx];
    const n = draw.numbers;
    if (n.length !== 6) continue;

    const a = n[0];
    const b = n[1];
    const c = n[2];
    const d = n[3];
    const e = n[4];
    const f = n[5];

    hist6Set.add(encode6(a, b, c, d, e, f));
    addOmbraVariants(n, ombraSet);

    // 6 five-number subsets
    hist5Set.add(encode5(b, c, d, e, f));
    hist5Set.add(encode5(a, c, d, e, f));
    hist5Set.add(encode5(a, b, d, e, f));
    hist5Set.add(encode5(a, b, c, e, f));
    hist5Set.add(encode5(a, b, c, d, f));
    hist5Set.add(encode5(a, b, c, d, e));

    // 15 four-number subsets
    for (let i = 0; i < 3; i += 1) {
      for (let j = i + 1; j < 4; j += 1) {
        for (let k = j + 1; k < 5; k += 1) {
          for (let l = k + 1; l < 6; l += 1) {
            hist4Set.add(encode4(n[i], n[j], n[k], n[l]));
          }
        }
      }
    }

    const delayStep = idx + 1;
    for (let i = 0; i < 6; i += 1) {
      const val = n[i];
      frequencies[val] += 1;
      if (lastSeenDates[val] === null) {
        delays[val] = delayStep;
        lastSeenDates[val] = draw.dateIso;
      }
      const decIdx = Math.min(8, Math.floor((val - 1) / 10));
      decinaDistribution[decIdx] += 1;
    }

    if (draw.superStar !== null && draw.superStar >= 1 && draw.superStar <= 90) {
      const ss = draw.superStar;
      superStarFrequencies[ss] += 1;
      if (superStarDelays[ss] > draws.length) {
        superStarDelays[ss] = delayStep;
      }
    }
  }

  const latestDraw = draws[0] ?? null;
  const latestNumbersMask = new Array<boolean>(91).fill(false);
  if (latestDraw) {
    for (const num of latestDraw.numbers) {
      latestNumbersMask[num] = true;
    }
  }

  const recentDraws12: boolean[][] = [];
  const limit12 = Math.min(12, draws.length);
  for (let i = 0; i < limit12; i += 1) {
    const mask = new Array<boolean>(91).fill(false);
    for (const num of draws[i].numbers) {
      mask[num] = true;
    }
    recentDraws12.push(mask);
  }

  const allStats: NumberStat[] = [];
  const ssStats: NumberStat[] = [];
  for (let num = 1; num <= 90; num += 1) {
    allStats.push({
      number: num,
      frequency: frequencies[num],
      currentDelay: delays[num],
      lastDrawDateIso: lastSeenDates[num],
    });
    ssStats.push({
      number: num,
      frequency: superStarFrequencies[num],
      currentDelay: superStarDelays[num],
      lastDrawDateIso: null,
    });
  }

  const topFrequent = [...allStats].sort((x, y) => y.frequency - x.frequency || x.number - y.number);
  const topOverdue = [...allStats].sort((x, y) => y.currentDelay - x.currentDelay || x.number - y.number);
  const topSuperStarOverdue = [...ssStats].sort(
    (x, y) => y.currentDelay - x.currentDelay || x.number - y.number
  );

  return {
    draws,
    totalDraws: draws.length,
    latestDraw,
    latestNumbersMask,
    recentDraws12,
    hist6Set,
    ombraSet,
    hist5Set,
    hist4Set,
    frequencies,
    delays,
    superStarFrequencies,
    superStarDelays,
    topFrequent,
    topOverdue,
    topSuperStarOverdue,
    decinaDistribution,
  };
}
