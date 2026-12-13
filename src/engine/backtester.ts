import { generateSestine } from "./generator";
import { encode4, encode5, encode6, type HistoricalIndex } from "./historicalIndex";
import { countOverlapSorted } from "./rules";
import type { CoverageMode, DrawRecord, GenerationStrategy, RulesConfig } from "./types";

export interface BacktestOptions {
  windowDraws: number; // e.g. 50 | 100 | 200
  linesPerDraw: number; // 2..15
  rules: RulesConfig;
  strategy: GenerationStrategy;
  coverageMode: CoverageMode;
  seed?: number;
}

export interface BacktestBestHit {
  drawDateDisplay: string;
  drawNumbers: number[];
  lineNumbers: number[];
  matchedNumbers: number[];
  matchedCount: number;
  matchedJolly: boolean;
}

export interface BacktestSideSummary {
  totalLinesPlayed: number;
  avgUniqueNumbersPerDraw: number;
  drawsWithAtLeastTwo: number;
  drawsWithPrizePct: number;
  hitCounts: {
    hit2: number;
    hit3: number;
    hit4: number;
    hit5: number;
    hit5Plus1: number;
    hit6: number;
  };
  totalMatchedNumbers: number;
  bestHit: BacktestBestHit | null;
}

export interface BacktestResult {
  windowDraws: number;
  linesPerDraw: number;
  durationMs: number;
  tiche: BacktestSideSummary;
  baseline: BacktestSideSummary;
}

function makePrng(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

function sampleUniformSix(rng: () => number): number[] {
  const pool = new Int8Array(90);
  for (let i = 0; i < 90; i += 1) pool[i] = i + 1;
  const picked = new Array<number>(6);
  for (let i = 0; i < 6; i += 1) {
    const j = i + Math.floor(rng() * (90 - i));
    const tmp = pool[i];
    pool[i] = pool[j];
    pool[j] = tmp;
    picked[i] = pool[i];
  }
  picked.sort((a, b) => a - b);
  return picked;
}

function addOmbraToSet(numbers: number[], ombraSet: Set<number>): void {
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
  ombraSet.add(
    encode6(plusCirc[0], plusCirc[1], plusCirc[2], plusCirc[3], plusCirc[4], plusCirc[5])
  );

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

function quantileFromHistogram(hist: Uint16Array, total: number, q: number): number {
  const target = Math.min(total - 1, Math.floor(total * q));
  let cum = 0;
  for (let v = 1; v <= 90; v += 1) {
    cum += hist[v];
    if (cum > target) return v;
  }
  return 90;
}

interface RollingHistoryState {
  index: HistoricalIndex;
  pairCounts: Uint16Array;
  transMatrix: Uint16Array;
  lastSeenChrono: Int32Array;
  posHist: Uint16Array[];
  recent50Queue: number[][];
}

function initRollingHistory(baseDesc: DrawRecord[]): RollingHistoryState {
  const N = baseDesc.length;
  const hist6Set = new Set<number>();
  const ombraSet = new Set<number>();
  const hist5Set = new Set<number>();
  const hist4Set = new Set<number>();
  const frequencies = new Array<number>(91).fill(0);
  const delays = new Array<number>(91).fill(N + 1);
  const superStarFrequencies = new Array<number>(91).fill(0);
  const superStarDelays = new Array<number>(91).fill(N + 1);
  const decinaDistribution = new Array<number>(9).fill(0);

  const pairCounts = new Uint16Array(91 * 91);
  const transMatrix = new Uint16Array(91 * 91);
  const lastSeenChrono = new Int32Array(91).fill(-1);
  const maxHistoricalDelay = new Array<number>(91).fill(0);
  const recent50Freq = new Array<number>(91).fill(0);
  const posHist = Array.from({ length: 6 }, () => new Uint16Array(91));

  for (let idx = 0; idx < N; idx += 1) {
    const d = baseDesc[idx];
    const n = d.numbers;
    if (n.length !== 6) continue;

    hist6Set.add(encode6(n[0], n[1], n[2], n[3], n[4], n[5]));
    addOmbraToSet(n, ombraSet);

    hist5Set.add(encode5(n[1], n[2], n[3], n[4], n[5]));
    hist5Set.add(encode5(n[0], n[2], n[3], n[4], n[5]));
    hist5Set.add(encode5(n[0], n[1], n[3], n[4], n[5]));
    hist5Set.add(encode5(n[0], n[1], n[2], n[4], n[5]));
    hist5Set.add(encode5(n[0], n[1], n[2], n[3], n[5]));
    hist5Set.add(encode5(n[0], n[1], n[2], n[3], n[4]));

    for (let i = 0; i < 3; i += 1) {
      for (let j = i + 1; j < 4; j += 1) {
        for (let k = j + 1; k < 5; k += 1) {
          for (let l = k + 1; l < 6; l += 1) {
            hist4Set.add(encode4(n[i], n[j], n[k], n[l]));
          }
        }
      }
    }

    const stepDelay = idx + 1;
    for (let i = 0; i < 6; i += 1) {
      const val = n[i];
      frequencies[val] += 1;
      if (idx < 50) recent50Freq[val] += 1;
      posHist[i][val] += 1;
      if (delays[val] > N) delays[val] = stepDelay;
      for (let j = i + 1; j < 6; j += 1) {
        pairCounts[val * 91 + n[j]] += 1;
      }
    }

    if (d.superStar !== null && d.superStar >= 1 && d.superStar <= 90) {
      superStarFrequencies[d.superStar] += 1;
      if (superStarDelays[d.superStar] > N) superStarDelays[d.superStar] = stepDelay;
    }
  }

  for (let i = 0; i < N - 1; i += 1) {
    const nextNums = baseDesc[i].numbers;
    const prevNums = baseDesc[i + 1].numbers;
    for (let p = 0; p < prevNums.length; p += 1) {
      const offset = prevNums[p] * 91;
      for (let q = 0; q < nextNums.length; q += 1) {
        transMatrix[offset + nextNums[q]] += 1;
      }
    }
  }

  for (let chrono = 0; chrono < N; chrono += 1) {
    const idx = N - 1 - chrono;
    const nums = baseDesc[idx].numbers;
    for (let i = 0; i < nums.length; i += 1) {
      const num = nums[i];
      const gap = lastSeenChrono[num] === -1 ? chrono : chrono - lastSeenChrono[num] - 1;
      if (gap > maxHistoricalDelay[num]) maxHistoricalDelay[num] = gap;
      lastSeenChrono[num] = chrono;
    }
  }

  const tensionScores = new Array<number>(91).fill(0);
  for (let num = 1; num <= 90; num += 1) {
    const missed = lastSeenChrono[num] === -1 ? N : N - 1 - lastSeenChrono[num];
    if (missed > maxHistoricalDelay[num]) maxHistoricalDelay[num] = missed;
    tensionScores[num] =
      maxHistoricalDelay[num] > 0 ? Math.min(1, missed / maxHistoricalDelay[num]) : 0;
  }

  const recent50Queue: number[][] = [];
  for (let i = Math.min(50, N) - 1; i >= 0; i -= 1) {
    recent50Queue.push(baseDesc[i].numbers);
  }

  const recentDraws12: boolean[][] = [];
  for (let i = 0; i < Math.min(12, N); i += 1) {
    const mask = new Array<boolean>(91).fill(false);
    for (const num of baseDesc[i].numbers) mask[num] = true;
    recentDraws12.push(mask);
  }

  const latestDraw = baseDesc[0] ?? null;
  const latestNumbersMask = new Array<boolean>(91).fill(false);
  const spyScoreFromLatest = new Array<number>(91).fill(0);
  if (latestDraw) {
    for (const num of latestDraw.numbers) {
      latestNumbersMask[num] = true;
      const offset = num * 91;
      for (let y = 1; y <= 90; y += 1) {
        spyScoreFromLatest[y] += transMatrix[offset + y];
      }
    }
  }

  const pairLift = new Float32Array(91 * 91).fill(1);
  if (N >= 100) {
    for (let a = 1; a <= 89; a += 1) {
      const fa = frequencies[a];
      const offset = a * 91;
      for (let b = a + 1; b <= 90; b += 1) {
        const exp = (75 / 89) * ((fa * frequencies[b]) / N);
        pairLift[offset + b] = exp > 0 ? pairCounts[offset + b] / exp : 1;
      }
    }
  }

  const positionCorridors5_95 = posHist.map((h) => ({
    min: quantileFromHistogram(h, N, 0.05),
    max: quantileFromHistogram(h, N, 0.95),
  }));
  const positionCorridors8_92 = posHist.map((h) => ({
    min: quantileFromHistogram(h, N, 0.08),
    max: quantileFromHistogram(h, N, 0.92),
  }));

  const index: HistoricalIndex = {
    draws: [], // unused by generator/validateCandidate directly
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
    topFrequent: [],
    topOverdue: [],
    topSuperStarOverdue: [],
    decinaDistribution,
    pairLift,
    maxHistoricalDelay,
    tensionScores,
    recent50Freq,
    spyScoreFromLatest,
    positionCorridors5_95,
    positionCorridors8_92,
  };

  return {
    index,
    pairCounts,
    transMatrix,
    lastSeenChrono,
    posHist,
    recent50Queue,
  };
}

function advanceRollingHistory(state: RollingHistoryState, draw: DrawRecord): void {
  const idx = state.index;
  const n = draw.numbers;
  if (n.length !== 6) return;

  const prevLatest = idx.latestDraw;
  const prevTotal = idx.totalDraws;
  idx.totalDraws = prevTotal + 1;
  const N = idx.totalDraws;

  idx.hist6Set.add(encode6(n[0], n[1], n[2], n[3], n[4], n[5]));
  addOmbraToSet(n, idx.ombraSet);

  idx.hist5Set.add(encode5(n[1], n[2], n[3], n[4], n[5]));
  idx.hist5Set.add(encode5(n[0], n[2], n[3], n[4], n[5]));
  idx.hist5Set.add(encode5(n[0], n[1], n[3], n[4], n[5]));
  idx.hist5Set.add(encode5(n[0], n[1], n[2], n[4], n[5]));
  idx.hist5Set.add(encode5(n[0], n[1], n[2], n[3], n[5]));
  idx.hist5Set.add(encode5(n[0], n[1], n[2], n[3], n[4]));

  for (let i = 0; i < 3; i += 1) {
    for (let j = i + 1; j < 4; j += 1) {
      for (let k = j + 1; k < 5; k += 1) {
        for (let l = k + 1; l < 6; l += 1) {
          idx.hist4Set.add(encode4(n[i], n[j], n[k], n[l]));
        }
      }
    }
  }

  for (let val = 1; val <= 90; val += 1) {
    idx.delays[val] += 1;
    idx.superStarDelays[val] += 1;
  }

  for (let i = 0; i < 6; i += 1) {
    const val = n[i];
    idx.frequencies[val] += 1;
    idx.delays[val] = 1;
    state.posHist[i][val] += 1;
    idx.recent50Freq[val] += 1;
    for (let j = i + 1; j < 6; j += 1) {
      state.pairCounts[val * 91 + n[j]] += 1;
    }
  }

  state.recent50Queue.push(n);
  if (state.recent50Queue.length > 50) {
    const evicted = state.recent50Queue.shift()!;
    for (let i = 0; i < evicted.length; i += 1) {
      idx.recent50Freq[evicted[i]] -= 1;
    }
  }

  if (draw.superStar !== null && draw.superStar >= 1 && draw.superStar <= 90) {
    idx.superStarFrequencies[draw.superStar] += 1;
    idx.superStarDelays[draw.superStar] = 1;
  }

  // Update recentDraws12 & latestDraw masks
  const newMask = new Array<boolean>(91).fill(false);
  for (let i = 0; i < 6; i += 1) newMask[n[i]] = true;
  idx.recentDraws12.unshift(newMask);
  if (idx.recentDraws12.length > 12) idx.recentDraws12.pop();
  idx.latestDraw = draw;
  idx.latestNumbersMask = newMask;

  // Update Spy transition matrix & spyScoreFromLatest
  if (prevLatest) {
    for (let p = 0; p < prevLatest.numbers.length; p += 1) {
      const offset = prevLatest.numbers[p] * 91;
      for (let q = 0; q < 6; q += 1) {
        state.transMatrix[offset + n[q]] += 1;
      }
    }
  }
  idx.spyScoreFromLatest.fill(0);
  for (let p = 0; p < 6; p += 1) {
    const offset = n[p] * 91;
    for (let y = 1; y <= 90; y += 1) {
      idx.spyScoreFromLatest[y] += state.transMatrix[offset + y];
    }
  }

  // Update maxHistoricalDelay & tensionScores
  const step = prevTotal;
  for (let i = 0; i < 6; i += 1) {
    const val = n[i];
    const gap = state.lastSeenChrono[val] === -1 ? step : step - state.lastSeenChrono[val] - 1;
    if (gap > idx.maxHistoricalDelay[val]) idx.maxHistoricalDelay[val] = gap;
    state.lastSeenChrono[val] = step;
  }
  for (let val = 1; val <= 90; val += 1) {
    const missed = state.lastSeenChrono[val] === -1 ? step + 1 : step - state.lastSeenChrono[val];
    if (missed > idx.maxHistoricalDelay[val]) idx.maxHistoricalDelay[val] = missed;
    idx.tensionScores[val] =
      idx.maxHistoricalDelay[val] > 0 ? Math.min(1, missed / idx.maxHistoricalDelay[val]) : 0;
  }

  // Recompute Pair Lift & Corridors (O(4005) + O(540) < 0.05ms)
  if (N >= 100) {
    for (let a = 1; a <= 89; a += 1) {
      const fa = idx.frequencies[a];
      const offset = a * 91;
      for (let b = a + 1; b <= 90; b += 1) {
        const exp = (75 / 89) * ((fa * idx.frequencies[b]) / N);
        idx.pairLift[offset + b] = exp > 0 ? state.pairCounts[offset + b] / exp : 1;
      }
    }
    for (let slot = 0; slot < 6; slot += 1) {
      idx.positionCorridors5_95[slot] = {
        min: quantileFromHistogram(state.posHist[slot], N, 0.05),
        max: quantileFromHistogram(state.posHist[slot], N, 0.95),
      };
      idx.positionCorridors8_92[slot] = {
        min: quantileFromHistogram(state.posHist[slot], N, 0.08),
        max: quantileFromHistogram(state.posHist[slot], N, 0.92),
      };
    }
  }
}

interface MutableAccumulator {
  totalLinesPlayed: number;
  sumUniqueNumbers: number;
  drawsWithAtLeastTwo: number;
  hit2: number;
  hit3: number;
  hit4: number;
  hit5: number;
  hit5Plus1: number;
  hit6: number;
  totalMatchedNumbers: number;
  bestHit: BacktestBestHit | null;
}

function createAccumulator(): MutableAccumulator {
  return {
    totalLinesPlayed: 0,
    sumUniqueNumbers: 0,
    drawsWithAtLeastTwo: 0,
    hit2: 0,
    hit3: 0,
    hit4: 0,
    hit5: 0,
    hit5Plus1: 0,
    hit6: 0,
    totalMatchedNumbers: 0,
    bestHit: null,
  };
}

function evaluateBatchOnDraw(
  acc: MutableAccumulator,
  lines: number[][],
  draw: DrawRecord
): void {
  const uniqueMask = new Uint8Array(91);
  let uniqueInDraw = 0;
  let drawHadPrize = false;

  for (const line of lines) {
    acc.totalLinesPlayed += 1;
    for (let i = 0; i < line.length; i += 1) {
      const num = line[i];
      if (!uniqueMask[num]) {
        uniqueMask[num] = 1;
        uniqueInDraw += 1;
      }
    }

    const matches = countOverlapSorted(line, draw.numbers);
    acc.totalMatchedNumbers += matches;

    const matchedJolly = matches === 5 && draw.jolly !== null && line.includes(draw.jolly);

    if (matches >= 2) {
      drawHadPrize = true;
      if (matches === 2) acc.hit2 += 1;
      else if (matches === 3) acc.hit3 += 1;
      else if (matches === 4) acc.hit4 += 1;
      else if (matches === 5 && matchedJolly) acc.hit5Plus1 += 1;
      else if (matches === 5) acc.hit5 += 1;
      else if (matches === 6) acc.hit6 += 1;
    }

    const score = matches * 2 + (matchedJolly ? 1 : 0);
    const prevScore = acc.bestHit
      ? acc.bestHit.matchedCount * 2 + (acc.bestHit.matchedJolly ? 1 : 0)
      : -1;

    if (score > prevScore) {
      const drawSet = new Set(draw.numbers);
      acc.bestHit = {
        drawDateDisplay: draw.dateDisplay,
        drawNumbers: draw.numbers,
        lineNumbers: line,
        matchedNumbers: line.filter((n) => drawSet.has(n)),
        matchedCount: matches,
        matchedJolly,
      };
    }
  }

  acc.sumUniqueNumbers += uniqueInDraw;
  if (drawHadPrize) acc.drawsWithAtLeastTwo += 1;
}

function finalizeAccumulator(acc: MutableAccumulator, windowDraws: number): BacktestSideSummary {
  const denom = Math.max(1, windowDraws);
  return {
    totalLinesPlayed: acc.totalLinesPlayed,
    avgUniqueNumbersPerDraw: Number((acc.sumUniqueNumbers / denom).toFixed(1)),
    drawsWithAtLeastTwo: acc.drawsWithAtLeastTwo,
    drawsWithPrizePct: Number(((acc.drawsWithAtLeastTwo / denom) * 100).toFixed(1)),
    hitCounts: {
      hit2: acc.hit2,
      hit3: acc.hit3,
      hit4: acc.hit4,
      hit5: acc.hit5,
      hit5Plus1: acc.hit5Plus1,
      hit6: acc.hit6,
    },
    totalMatchedNumbers: acc.totalMatchedNumbers,
    bestHit: acc.bestHit,
  };
}

/**
 * Runs a strict walk-forward historical backtest over the most recent `windowDraws`
 * draws, comparing Tiche against a pure uniform random generator using ONLY prior history at every step.
 */
export function runWalkForwardBacktest(
  rawDraws: DrawRecord[],
  options: BacktestOptions
): BacktestResult {
  const t0 = performance.now();
  const sortedDesc = [...rawDraws].sort((a, b) => b.dateIso.localeCompare(a.dateIso));
  const maxTestWindow = Math.max(0, sortedDesc.length - 120);
  const windowDraws = Math.max(1, Math.min(options.windowDraws, maxTestWindow || sortedDesc.length));
  const linesPerDraw = Math.max(2, Math.min(15, Math.floor(options.linesPerDraw)));

  const baseDesc = sortedDesc.slice(windowDraws);
  const rolling = initRollingHistory(baseDesc);

  const seed = options.seed ?? 0x517cc1b7;
  const ticheRng = makePrng(seed);
  const baselineRng = makePrng((seed ^ 0x9e3779b9) >>> 0);

  const ticheAcc = createAccumulator();
  const baseAcc = createAccumulator();

  for (let k = windowDraws - 1; k >= 0; k -= 1) {
    const targetDraw = sortedDesc[k];

    const ticheGen = generateSestine(
      rolling.index,
      {
        count: linesPerDraw,
        strategy: options.strategy,
        coverageMode: options.coverageMode,
        includeSuperStar: false,
        rules: options.rules,
      },
      ticheRng
    );
    const ticheLines = ticheGen.lines.map((l) => l.numbers);

    const baseLines: number[][] = [];
    for (let i = 0; i < linesPerDraw; i += 1) {
      baseLines.push(sampleUniformSix(baselineRng));
    }

    evaluateBatchOnDraw(ticheAcc, ticheLines, targetDraw);
    evaluateBatchOnDraw(baseAcc, baseLines, targetDraw);

    advanceRollingHistory(rolling, targetDraw);
  }

  return {
    windowDraws,
    linesPerDraw,
    durationMs: Math.max(1, Math.round(performance.now() - t0)),
    tiche: finalizeAccumulator(ticheAcc, windowDraws),
    baseline: finalizeAccumulator(baseAcc, windowDraws),
  };
}
