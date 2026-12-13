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

export interface PositionCorridor {
  min: number;
  max: number;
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
  pairLift: Float32Array; // 91*91, indexed by a*91+b (a < b)
  maxHistoricalDelay: number[]; // index 1..90 (missed draws record)
  tensionScores: number[]; // index 1..90 (0..1)
  recent50Freq: number[]; // index 1..90
  spyScoreFromLatest: number[]; // index 1..90
  positionCorridors5_95: PositionCorridor[]; // 6 entries for N1..N6
  positionCorridors8_92: PositionCorridor[]; // 6 entries for N1..N6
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

export const DEFAULT_CORRIDORS_5_95: PositionCorridor[] = [
  { min: 1, max: 36 },
  { min: 7, max: 52 },
  { min: 15, max: 66 },
  { min: 26, max: 76 },
  { min: 40, max: 85 },
  { min: 57, max: 90 },
];

export const DEFAULT_CORRIDORS_8_92: PositionCorridor[] = [
  { min: 2, max: 31 },
  { min: 8, max: 47 },
  { min: 17, max: 62 },
  { min: 29, max: 73 },
  { min: 43, max: 83 },
  { min: 60, max: 89 },
];

export function buildHistoricalIndex(rawDraws: DrawRecord[]): HistoricalIndex {
  const draws = [...rawDraws].sort((a, b) => b.dateIso.localeCompare(a.dateIso));
  const N = draws.length;
  const hist6Set = new Set<number>();
  const ombraSet = new Set<number>();
  const hist5Set = new Set<number>();
  const hist4Set = new Set<number>();

  const frequencies = new Array<number>(91).fill(0);
  const delays = new Array<number>(91).fill(N + 1);
  const lastSeenDates = new Array<string | null>(91).fill(null);

  const superStarFrequencies = new Array<number>(91).fill(0);
  const superStarDelays = new Array<number>(91).fill(N + 1);
  const decinaDistribution = new Array<number>(9).fill(0);

  const pairCounts = new Uint16Array(91 * 91);
  const recent50Freq = new Array<number>(91).fill(0);
  const posValues: number[][] = [[], [], [], [], [], []];

  for (let idx = 0; idx < N; idx += 1) {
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
      if (idx < 50) recent50Freq[val] += 1;
      posValues[i].push(val);
      if (lastSeenDates[val] === null) {
        delays[val] = delayStep;
        lastSeenDates[val] = draw.dateIso;
      }
      const decIdx = Math.min(8, Math.floor((val - 1) / 10));
      decinaDistribution[decIdx] += 1;
      for (let j = i + 1; j < 6; j += 1) {
        pairCounts[val * 91 + n[j]] += 1;
      }
    }

    if (draw.superStar !== null && draw.superStar >= 1 && draw.superStar <= 90) {
      const ss = draw.superStar;
      superStarFrequencies[ss] += 1;
      if (superStarDelays[ss] > N) {
        superStarDelays[ss] = delayStep;
      }
    }
  }

  // Pair Lift (1 <= a < b <= 90)
  const pairLift = new Float32Array(91 * 91).fill(1);
  if (N >= 100) {
    for (let a = 1; a <= 89; a += 1) {
      const fa = frequencies[a];
      const baseOffset = a * 91;
      for (let b = a + 1; b <= 90; b += 1) {
        const expected = (75 / 89) * ((fa * frequencies[b]) / N);
        pairLift[baseOffset + b] = expected > 0 ? pairCounts[baseOffset + b] / expected : 1;
      }
    }
  }

  // Max historical delay (missed draws) and Tension Score (0..1)
  const lastSeenChrono = new Int32Array(91).fill(-1);
  const maxHistoricalDelay = new Array<number>(91).fill(0);
  for (let chrono = 0; chrono < N; chrono += 1) {
    const idx = N - 1 - chrono;
    const nums = draws[idx].numbers;
    if (nums.length !== 6) continue;
    for (let i = 0; i < 6; i += 1) {
      const num = nums[i];
      const gap = lastSeenChrono[num] === -1 ? chrono : chrono - lastSeenChrono[num] - 1;
      if (gap > maxHistoricalDelay[num]) {
        maxHistoricalDelay[num] = gap;
      }
      lastSeenChrono[num] = chrono;
    }
  }
  const tensionScores = new Array<number>(91).fill(0);
  for (let num = 1; num <= 90; num += 1) {
    const missed = lastSeenChrono[num] === -1 ? N : N - 1 - lastSeenChrono[num];
    if (missed > maxHistoricalDelay[num]) {
      maxHistoricalDelay[num] = missed;
    }
    const maxRec = maxHistoricalDelay[num];
    tensionScores[num] = maxRec > 0 ? Math.min(1, missed / maxRec) : 0;
  }

  // Empirical positional corridors N1..N6
  let positionCorridors5_95 = DEFAULT_CORRIDORS_5_95;
  let positionCorridors8_92 = DEFAULT_CORRIDORS_8_92;
  if (N >= 100) {
    positionCorridors5_95 = [];
    positionCorridors8_92 = [];
    for (let slot = 0; slot < 6; slot += 1) {
      const sorted = [...posValues[slot]].sort((x, y) => x - y);
      const len = sorted.length;
      if (len === 0) {
        positionCorridors5_95.push(DEFAULT_CORRIDORS_5_95[slot]);
        positionCorridors8_92.push(DEFAULT_CORRIDORS_8_92[slot]);
      } else {
        positionCorridors5_95.push({
          min: sorted[Math.floor(len * 0.05)],
          max: sorted[Math.min(len - 1, Math.floor(len * 0.95))],
        });
        positionCorridors8_92.push({
          min: sorted[Math.floor(len * 0.08)],
          max: sorted[Math.min(len - 1, Math.floor(len * 0.92))],
        });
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

  // Spy scores conditioned on latestDraw numbers (t -> t+1 transitions)
  const spyScoreFromLatest = new Array<number>(91).fill(0);
  if (N >= 2 && latestDraw) {
    for (let i = 0; i < N - 1; i += 1) {
      const prevNums = draws[i + 1].numbers;
      let matchedLatest = 0;
      for (let p = 0; p < prevNums.length; p += 1) {
        if (latestNumbersMask[prevNums[p]]) matchedLatest += 1;
      }
      if (matchedLatest > 0) {
        const nextNums = draws[i].numbers;
        for (let q = 0; q < nextNums.length; q += 1) {
          spyScoreFromLatest[nextNums[q]] += matchedLatest;
        }
      }
    }
  }

  const recentDraws12: boolean[][] = [];
  const limit12 = Math.min(12, N);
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
    totalDraws: N,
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
    pairLift,
    maxHistoricalDelay,
    tensionScores,
    recent50Freq,
    spyScoreFromLatest,
    positionCorridors5_95,
    positionCorridors8_92,
  };
}
