import type { DrawRecord } from "./types";

export type PeriodFilter = "all" | "5y" | "1y" | "100";

export interface PairStat {
  a: number;
  b: number;
  count: number;
  delay: number; // draws since last seen together (0 = latest draw)
  lastDateDisplay: string | null;
}

export interface CompanionStat {
  number: number;
  count: number;
  delay: number;
  lift: number;
}

export interface PairAnalytics {
  totalDraws: number;
  expectedAvgPerPair: number;
  topFrequentPairs: PairStat[];
  leastFrequentPairs: PairStat[];
  topOverduePairs: PairStat[];
  getCompanionsForNumber: (num: number) => {
    bestCompanions: CompanionStat[];
    worstCompanions: CompanionStat[];
  };
}

export interface SpyStat {
  number: number;
  count: number;
  pct: number;
}

export interface SpyAnalytics {
  totalTransitions: number;
  latestDrawNumbers: number[];
  latestDrawDateDisplay: string | null;
  latestCombinedSpies: SpyStat[];
  getSpiesForNumber: (num: number) => SpyStat[];
}

export interface TensionNumberStat {
  number: number;
  frequency: number;
  currentDelay: number;
  maxHistoricalDelay: number;
  tensionPct: number;
}

export interface TripleStat {
  numbers: [number, number, number];
  count: number;
  lastDateDisplay: string | null;
  delay: number;
}

export interface TensionAndTriplesAnalytics {
  topTension: TensionNumberStat[];
  allNumbers: TensionNumberStat[];
  topTriples: TripleStat[];
}

export interface HeatmapCell {
  number: number;
  recentCount: number;
  historicalCount: number;
  deltaPct: number;
  heatLevel: -2 | -1 | 0 | 1 | 2;
  currentDelay: number;
}

export interface HeatmapTrendAnalytics {
  windowSize: number;
  cells: HeatmapCell[];
  hottest: HeatmapCell[];
  coldest: HeatmapCell[];
}

export interface RecentDrawTrendPoint {
  dateIso: string;
  dateDisplay: string;
  sum: number;
  evenCount: number;
  lowCount: number;
  consecPairs: number;
}

export interface RecentTrendAnalytics {
  points: RecentDrawTrendPoint[];
  avgSum: number;
  avgEven: number;
  avgLow: number;
  avgConsecPairs: number;
}

export interface PositionStat {
  slotLabel: string; // N1..N6
  min: number;
  max: number;
  avg: number;
  median: number;
  topNumbers: Array<{ number: number; count: number }>;
}

export interface BonusBallStat {
  number: number;
  count: number;
  delay: number;
}

export interface PositionAndBonusAnalytics {
  positions: PositionStat[];
  jollyTopFrequent: BonusBallStat[];
  jollyTopOverdue: BonusBallStat[];
  superStarTopFrequent: BonusBallStat[];
  superStarTopOverdue: BonusBallStat[];
  superStarOverlapWithMainCount: number;
}

function shiftIsoYears(dateIso: string, years: number): string {
  const [y, m, d] = dateIso.split("-").map(Number);
  return `${String(y - years).padStart(4, "0")}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
}

/**
 * Slices a descending-sorted draws list according to the selected historical period.
 */
export function sliceDrawsByPeriod(draws: DrawRecord[], period: PeriodFilter): DrawRecord[] {
  if (period === "all" || draws.length === 0) return draws;
  if (period === "100") return draws.slice(0, 100);
  const latestIso = draws[0].dateIso;
  const cutoff = period === "5y" ? shiftIsoYears(latestIso, 5) : shiftIsoYears(latestIso, 1);
  return draws.filter((d) => d.dateIso >= cutoff);
}

/**
 * Computes all 4,005 pair frequencies, delays, and per-number affinity (Lift).
 */
export function computePairAnalytics(draws: DrawRecord[]): PairAnalytics {
  const N = draws.length;
  const counts = new Uint16Array(91 * 91);
  const lastIdx = new Int32Array(91 * 91).fill(-1);
  const singleCounts = new Uint16Array(91);

  for (let idx = 0; idx < N; idx += 1) {
    const nums = draws[idx].numbers;
    if (nums.length !== 6) continue;
    for (let i = 0; i < 6; i += 1) {
      const a = nums[i];
      singleCounts[a] += 1;
      for (let j = i + 1; j < 6; j += 1) {
        const b = nums[j];
        const cell = a * 91 + b;
        counts[cell] += 1;
        if (lastIdx[cell] === -1) {
          lastIdx[cell] = idx;
        }
      }
    }
  }

  const allPairs: PairStat[] = [];
  for (let a = 1; a <= 89; a += 1) {
    for (let b = a + 1; b <= 90; b += 1) {
      const cell = a * 91 + b;
      const seenIdx = lastIdx[cell];
      allPairs.push({
        a,
        b,
        count: counts[cell],
        delay: seenIdx === -1 ? N : seenIdx,
        lastDateDisplay: seenIdx === -1 ? null : draws[seenIdx].dateDisplay,
      });
    }
  }

  const topFrequentPairs = [...allPairs]
    .sort((x, y) => y.count - x.count || x.delay - y.delay || x.a - y.a || x.b - y.b)
    .slice(0, 15);

  const leastFrequentPairs = [...allPairs]
    .sort((x, y) => x.count - y.count || y.delay - x.delay || x.a - y.a || x.b - y.b)
    .slice(0, 15);

  const topOverduePairs = [...allPairs]
    .sort((x, y) => y.delay - x.delay || y.count - x.count || x.a - y.a || x.b - y.b)
    .slice(0, 15);

  const getCompanionsForNumber = (num: number) => {
    const companions: CompanionStat[] = [];
    const fa = singleCounts[num];
    for (let other = 1; other <= 90; other += 1) {
      if (other === num) continue;
      const a = num < other ? num : other;
      const b = num < other ? other : num;
      const cell = a * 91 + b;
      const count = counts[cell];
      const seenIdx = lastIdx[cell];
      const fb = singleCounts[other];
      const expected = N > 0 ? (75 / 89) * ((fa * fb) / N) : 0;
      const lift = expected > 0 ? Number((count / expected).toFixed(2)) : 0;
      companions.push({
        number: other,
        count,
        delay: seenIdx === -1 ? N : seenIdx,
        lift,
      });
    }

    const bestCompanions = [...companions]
      .sort((x, y) => y.count - x.count || y.lift - x.lift || x.delay - y.delay)
      .slice(0, 8);
    const worstCompanions = [...companions]
      .sort((x, y) => x.count - y.count || x.lift - y.lift || y.delay - x.delay)
      .slice(0, 8);

    return { bestCompanions, worstCompanions };
  };

  return {
    totalDraws: N,
    expectedAvgPerPair: N > 0 ? Number(((N * 15) / 4005).toFixed(2)) : 0,
    topFrequentPairs,
    leastFrequentPairs,
    topOverduePairs,
    getCompanionsForNumber,
  };
}

/**
 * Computes transition matrix t -> t+1 ("Numeri Spia") across descending-sorted draws.
 */
export function computeSpyAnalytics(draws: DrawRecord[]): SpyAnalytics {
  const trans = new Uint16Array(91 * 91);
  const causeCounts = new Uint16Array(91);
  const totalTransitions = Math.max(0, draws.length - 1);

  for (let i = 0; i < draws.length - 1; i += 1) {
    const nextDraw = draws[i].numbers; // t + 1
    const prevDraw = draws[i + 1].numbers; // t
    for (let p = 0; p < prevDraw.length; p += 1) {
      const x = prevDraw[p];
      causeCounts[x] += 1;
      const rowOffset = x * 91;
      for (let q = 0; q < nextDraw.length; q += 1) {
        trans[rowOffset + nextDraw[q]] += 1;
      }
    }
  }

  const getSpiesForNumber = (num: number): SpyStat[] => {
    const total = causeCounts[num];
    const rowOffset = num * 91;
    const list: SpyStat[] = [];
    for (let y = 1; y <= 90; y += 1) {
      const count = trans[rowOffset + y];
      list.push({
        number: y,
        count,
        pct: total > 0 ? Number(((count / total) * 100).toFixed(1)) : 0,
      });
    }
    return list.sort((a, b) => b.count - a.count || a.number - b.number).slice(0, 10);
  };

  const latestDraw = draws[0] ?? null;
  const latestNums = latestDraw?.numbers ?? [];
  let combinedDenom = 0;
  for (const x of latestNums) combinedDenom += causeCounts[x];

  const combinedList: SpyStat[] = [];
  for (let y = 1; y <= 90; y += 1) {
    let score = 0;
    for (const x of latestNums) {
      score += trans[x * 91 + y];
    }
    combinedList.push({
      number: y,
      count: score,
      pct: combinedDenom > 0 ? Number(((score / combinedDenom) * 100).toFixed(1)) : 0,
    });
  }

  return {
    totalTransitions,
    latestDrawNumbers: latestNums,
    latestDrawDateDisplay: latestDraw?.dateDisplay ?? null,
    latestCombinedSpies: combinedList
      .sort((a, b) => b.count - a.count || a.number - b.number)
      .slice(0, 12),
    getSpiesForNumber,
  };
}

/**
 * Computes current delay vs historical record delay (Tension Index) and Top 12 historical triples.
 */
export function computeTensionAndTriples(draws: DrawRecord[]): TensionAndTriplesAnalytics {
  const N = draws.length;
  const freq = new Uint16Array(91);
  const currentDelay = new Int32Array(91).fill(N);
  const maxDelay = new Int32Array(91).fill(0);
  const lastSeenStep = new Int32Array(91).fill(-1);

  // Iterate chronologically from oldest (N-1) to newest (0)
  for (let chrono = 0; chrono < N; chrono += 1) {
    const idx = N - 1 - chrono;
    const nums = draws[idx].numbers;
    for (let i = 0; i < nums.length; i += 1) {
      const n = nums[i];
      freq[n] += 1;
      const gap = lastSeenStep[n] === -1 ? chrono : chrono - lastSeenStep[n] - 1;
      if (gap > maxDelay[n]) maxDelay[n] = gap;
      lastSeenStep[n] = chrono;
    }
  }

  const allNumbers: TensionNumberStat[] = [];
  for (let n = 1; n <= 90; n += 1) {
    const cur = lastSeenStep[n] === -1 ? N : N - 1 - lastSeenStep[n];
    currentDelay[n] = cur;
    const maxRec = Math.max(maxDelay[n], cur);
    const tensionPct = maxRec > 0 ? Math.min(100, Math.round((cur / maxRec) * 100)) : 0;
    allNumbers.push({
      number: n,
      frequency: freq[n],
      currentDelay: cur,
      maxHistoricalDelay: maxRec,
      tensionPct,
    });
  }

  const topTension = [...allNumbers]
    .sort((a, b) => b.tensionPct - a.tensionPct || b.currentDelay - a.currentDelay)
    .slice(0, 12);

  // Triples via base-91 integer encoding
  const tripleCounts = new Map<number, { count: number; firstIdx: number }>();
  for (let idx = 0; idx < N; idx += 1) {
    const s = draws[idx].numbers;
    if (s.length !== 6) continue;
    for (let i = 0; i < 4; i += 1) {
      for (let j = i + 1; j < 5; j += 1) {
        for (let k = j + 1; k < 6; k += 1) {
          const key = s[i] * 8281 + s[j] * 91 + s[k];
          const entry = tripleCounts.get(key);
          if (entry) {
            entry.count += 1;
          } else {
            tripleCounts.set(key, { count: 1, firstIdx: idx });
          }
        }
      }
    }
  }

  const topTriples: TripleStat[] = Array.from(tripleCounts.entries())
    .filter(([, val]) => val.count >= 2)
    .sort((a, b) => b[1].count - a[1].count || a[1].firstIdx - b[1].firstIdx)
    .slice(0, 12)
    .map(([key, val]) => {
      const c = key % 91;
      const rem = (key - c) / 91;
      const b = rem % 91;
      const a = (rem - b) / 91;
      return {
        numbers: [a, b, c],
        count: val.count,
        lastDateDisplay: draws[val.firstIdx]?.dateDisplay ?? null,
        delay: val.firstIdx,
      };
    });

  return { topTension, allNumbers, topTriples };
}

/**
 * Computes a 1..90 board heatmap comparing recent window frequency vs full historical frequency.
 */
export function computeHeatmapTrend(draws: DrawRecord[], windowSize = 100): HeatmapTrendAnalytics {
  const N = draws.length;
  const effWindow = Math.min(N, Math.max(1, windowSize));
  const histCounts = new Uint16Array(91);
  const recentCounts = new Uint16Array(91);
  const delays = new Int32Array(91).fill(N);

  for (let idx = 0; idx < N; idx += 1) {
    const nums = draws[idx].numbers;
    for (let i = 0; i < nums.length; i += 1) {
      const n = nums[i];
      histCounts[n] += 1;
      if (idx < effWindow) recentCounts[n] += 1;
      if (delays[n] === N) delays[n] = idx;
    }
  }

  const cells: HeatmapCell[] = [];
  for (let n = 1; n <= 90; n += 1) {
    const recentRate = effWindow > 0 ? recentCounts[n] / effWindow : 0;
    const histRate = N > 0 ? histCounts[n] / N : 0;
    const deltaPct = histRate > 0 ? Math.round(((recentRate - histRate) / histRate) * 100) : 0;
    const heatLevel: HeatmapCell["heatLevel"] =
      deltaPct >= 45 ? 2 : deltaPct >= 15 ? 1 : deltaPct <= -45 ? -2 : deltaPct <= -15 ? -1 : 0;

    cells.push({
      number: n,
      recentCount: recentCounts[n],
      historicalCount: histCounts[n],
      deltaPct,
      heatLevel,
      currentDelay: delays[n],
    });
  }

  const hottest = [...cells]
    .sort((a, b) => b.deltaPct - a.deltaPct || b.recentCount - a.recentCount)
    .slice(0, 8);
  const coldest = [...cells]
    .sort((a, b) => a.deltaPct - b.deltaPct || b.currentDelay - a.currentDelay)
    .slice(0, 8);

  return { windowSize: effWindow, cells, hottest, coldest };
}

/**
 * Computes chronological trend over the most recent N draws (default 30).
 */
export function computeRecentTrend(draws: DrawRecord[], count = 30): RecentTrendAnalytics {
  const slice = draws.slice(0, count).reverse();
  let sumTotal = 0;
  let evenTotal = 0;
  let lowTotal = 0;
  let consecTotal = 0;

  const points: RecentDrawTrendPoint[] = slice.map((d) => {
    const n = d.numbers;
    const sum = n.reduce((acc, x) => acc + x, 0);
    const evenCount = n.filter((x) => x % 2 === 0).length;
    const lowCount = n.filter((x) => x <= 45).length;
    let consecPairs = 0;
    for (let i = 0; i < n.length - 1; i += 1) {
      if (n[i + 1] - n[i] === 1) consecPairs += 1;
    }
    sumTotal += sum;
    evenTotal += evenCount;
    lowTotal += lowCount;
    consecTotal += consecPairs;
    return {
      dateIso: d.dateIso,
      dateDisplay: d.dateDisplay,
      sum,
      evenCount,
      lowCount,
      consecPairs,
    };
  });

  const len = Math.max(1, points.length);
  return {
    points,
    avgSum: Number((sumTotal / len).toFixed(1)),
    avgEven: Number((evenTotal / len).toFixed(2)),
    avgLow: Number((lowTotal / len).toFixed(2)),
    avgConsecPairs: Number((consecTotal / len).toFixed(2)),
  };
}

/**
 * Computes ordered position stats (N1..N6) and dedicated Jolly & SuperStar analytics.
 */
export function computePositionAndBonusStats(draws: DrawRecord[]): PositionAndBonusAnalytics {
  const N = draws.length;
  const posValues: number[][] = [[], [], [], [], [], []];
  const posCounts: Uint16Array[] = Array.from({ length: 6 }, () => new Uint16Array(91));

  const jollyFreq = new Uint16Array(91);
  const jollyDelay = new Int32Array(91).fill(N);
  const ssFreq = new Uint16Array(91);
  const ssDelay = new Int32Array(91).fill(N);
  let superStarOverlapWithMainCount = 0;

  for (let idx = 0; idx < N; idx += 1) {
    const d = draws[idx];
    if (d.numbers.length === 6) {
      for (let slot = 0; slot < 6; slot += 1) {
        const val = d.numbers[slot];
        posValues[slot].push(val);
        posCounts[slot][val] += 1;
      }
    }
    if (d.jolly !== null && d.jolly >= 1 && d.jolly <= 90) {
      jollyFreq[d.jolly] += 1;
      if (jollyDelay[d.jolly] === N) jollyDelay[d.jolly] = idx;
    }
    if (d.superStar !== null && d.superStar >= 1 && d.superStar <= 90) {
      ssFreq[d.superStar] += 1;
      if (ssDelay[d.superStar] === N) ssDelay[d.superStar] = idx;
      if (d.numbers.includes(d.superStar)) {
        superStarOverlapWithMainCount += 1;
      }
    }
  }

  const positions: PositionStat[] = posValues.map((vals, slot) => {
    const sorted = [...vals].sort((a, b) => a - b);
    const len = sorted.length;
    const sum = sorted.reduce((acc, v) => acc + v, 0);
    const topNums: Array<{ number: number; count: number }> = [];
    for (let n = 1; n <= 90; n += 1) {
      if (posCounts[slot][n] > 0) {
        topNums.push({ number: n, count: posCounts[slot][n] });
      }
    }
    topNums.sort((a, b) => b.count - a.count || a.number - b.number);
    return {
      slotLabel: `N${slot + 1}`,
      min: sorted[0] ?? 0,
      max: sorted[len - 1] ?? 0,
      avg: len > 0 ? Number((sum / len).toFixed(1)) : 0,
      median: len > 0 ? sorted[Math.floor(len / 2)] : 0,
      topNumbers: topNums.slice(0, 5),
    };
  });

  const buildBonusList = (freqArr: Uint16Array, delayArr: Int32Array): BonusBallStat[] => {
    const arr: BonusBallStat[] = [];
    for (let n = 1; n <= 90; n += 1) {
      arr.push({ number: n, count: freqArr[n], delay: delayArr[n] });
    }
    return arr;
  };

  const jollyAll = buildBonusList(jollyFreq, jollyDelay);
  const ssAll = buildBonusList(ssFreq, ssDelay);

  return {
    positions,
    jollyTopFrequent: [...jollyAll].sort((a, b) => b.count - a.count || a.number - b.number).slice(0, 8),
    jollyTopOverdue: [...jollyAll].sort((a, b) => b.delay - a.delay || a.number - b.number).slice(0, 8),
    superStarTopFrequent: [...ssAll].sort((a, b) => b.count - a.count || a.number - b.number).slice(0, 8),
    superStarTopOverdue: [...ssAll].sort((a, b) => b.delay - a.delay || a.number - b.number).slice(0, 8),
    superStarOverlapWithMainCount,
  };
}
