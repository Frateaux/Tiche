import { encode4, encode5, type HistoricalIndex } from "./historicalIndex";
import { computeLinePairLiftStats, countOverlapSorted, validateCandidate } from "./rules";
import type {
  CoverageMode,
  GeneratedLine,
  GenerationResult,
  GenerationStrategy,
  LineMetrics,
  RulesConfig,
} from "./types";

export interface GenerateOptions {
  count: number; // 2..100
  strategy: GenerationStrategy;
  coverageMode?: CoverageMode;
  includeSuperStar: boolean;
  rules: RulesConfig;
}

const ALL_NUMBERS_POOL: number[] = Array.from({ length: 90 }, (_, i) => i + 1);

function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

function buildNumberWeights(index: HistoricalIndex, strategy: GenerationStrategy): number[] {
  const weights = new Array<number>(91).fill(1);
  if (strategy === "uniform" || index.totalDraws === 0) {
    return weights;
  }

  const avgFreq = (index.totalDraws * 6) / 90;
  const maxDelay = Math.max(1, ...index.delays.slice(1));

  if (strategy === "smart") {
    let spySum = 0;
    for (let n = 1; n <= 90; n += 1) {
      spySum += index.spyScoreFromLatest[n] ?? 0;
    }
    const meanSpy = spySum / 90;
    const recentWindow = Math.max(1, Math.min(50, index.totalDraws));

    for (let n = 1; n <= 90; n += 1) {
      const spyRatio =
        meanSpy > 0 ? clamp((index.spyScoreFromLatest[n] ?? 0) / meanSpy, 0.35, 2.2) : 1;
      const tension = clamp(index.tensionScores[n] ?? 0, 0, 1);
      const histRate = index.frequencies[n] / index.totalDraws;
      const recentRate = (index.recent50Freq[n] ?? 0) / recentWindow;
      const heatMomentum = histRate > 0 ? clamp(recentRate / histRate, 0.25, 2.2) : 1;
      weights[n] = 0.45 + 0.55 * spyRatio + 0.5 * tension + 0.35 * heatMomentum;
    }
    return weights;
  }

  for (let n = 1; n <= 90; n += 1) {
    const freqRatio = index.frequencies[n] / Math.max(1, avgFreq);
    const delayRatio = index.delays[n] / maxDelay;

    if (strategy === "frequent") {
      weights[n] = 0.5 + 1.15 * freqRatio;
    } else if (strategy === "overdue") {
      weights[n] = 0.55 + 1.35 * delayRatio;
    } else {
      // mixed: smooth balance between frequency and delay
      weights[n] = 0.65 + 0.55 * freqRatio + 0.65 * delayRatio;
    }
  }
  return weights;
}

function sampleWeightedSixFromPool(
  pool: number[],
  weights: number[],
  rng: () => number
): number[] {
  const len = pool.length;
  const available = new Int8Array(len);
  const availWeights = new Float64Array(len);
  let totalWeight = 0;

  for (let i = 0; i < len; i += 1) {
    const num = pool[i];
    available[i] = num;
    const w = Math.max(0.0001, weights[num] ?? 1);
    availWeights[i] = w;
    totalWeight += w;
  }

  let remainingLen = len;
  const picked = new Array<number>(6);

  for (let pick = 0; pick < 6; pick += 1) {
    let target = rng() * totalWeight;
    let chosenIdx = remainingLen - 1;
    for (let i = 0; i < remainingLen; i += 1) {
      target -= availWeights[i];
      if (target <= 0) {
        chosenIdx = i;
        break;
      }
    }

    picked[pick] = available[chosenIdx];
    totalWeight -= availWeights[chosenIdx];

    const lastIdx = remainingLen - 1;
    available[chosenIdx] = available[lastIdx];
    availWeights[chosenIdx] = availWeights[lastIdx];
    remainingLen -= 1;
  }

  picked.sort((a, b) => a - b);
  return picked;
}

function computeLineMetrics(nums: number[], index: HistoricalIndex): LineMetrics {
  let sum = 0;
  let evenCount = 0;
  let lowCount = 0;
  let delaySum = 0;
  const decSet = new Set<number>();

  for (let i = 0; i < 6; i += 1) {
    const n = nums[i];
    sum += n;
    if (n % 2 === 0) evenCount += 1;
    if (n <= 45) lowCount += 1;
    delaySum += index.delays[n] ?? 0;
    decSet.add(Math.floor((n - 1) / 10));
  }

  let maxGap = 0;
  for (let i = 0; i < 5; i += 1) {
    const g = nums[i + 1] - nums[i];
    if (g > maxGap) maxGap = g;
  }

  // Exact max historical overlap <= 3 vs 4 vs 5 check
  let maxHistoricalOverlap = 0;
  const [a, b, c, d, e, f] = nums;
  const has5 =
    index.hist5Set.has(encode5(b, c, d, e, f)) ||
    index.hist5Set.has(encode5(a, c, d, e, f)) ||
    index.hist5Set.has(encode5(a, b, d, e, f)) ||
    index.hist5Set.has(encode5(a, b, c, e, f)) ||
    index.hist5Set.has(encode5(a, b, c, d, f)) ||
    index.hist5Set.has(encode5(a, b, c, d, e));

  if (has5) {
    maxHistoricalOverlap = 5;
  } else {
    let has4 = false;
    for (let i = 0; i < 3 && !has4; i += 1) {
      for (let j = i + 1; j < 4 && !has4; j += 1) {
        for (let k = j + 1; k < 5 && !has4; k += 1) {
          for (let l = k + 1; l < 6 && !has4; l += 1) {
            if (index.hist4Set.has(encode4(nums[i], nums[j], nums[k], nums[l]))) {
              has4 = true;
            }
          }
        }
      }
    }
    maxHistoricalOverlap = has4 ? 4 : 3;
  }

  const { avgLift } = computeLinePairLiftStats(nums, index.pairLift);

  return {
    sum,
    evenCount,
    oddCount: 6 - evenCount,
    lowCount,
    highCount: 6 - lowCount,
    spread: nums[5] - nums[0],
    maxGap,
    distinctDecine: decSet.size,
    avgDelay: Number((delaySum / 6).toFixed(1)),
    avgPairLift: Number(avgLift.toFixed(2)),
    maxHistoricalOverlap,
  };
}

function pickSuperStar(
  index: HistoricalIndex,
  strategy: GenerationStrategy,
  usedSuperStars: Set<number>,
  rng: () => number
): number {
  const latestSS = index.latestDraw?.superStar ?? null;
  const weights = new Array<number>(91).fill(1);

  if (strategy !== "uniform" && index.totalDraws > 0) {
    const avgFreq = Math.max(1, index.totalDraws / 90);
    const maxDelay = Math.max(1, ...index.superStarDelays.slice(1));
    for (let n = 1; n <= 90; n += 1) {
      const fRatio = index.superStarFrequencies[n] / avgFreq;
      const dRatio = index.superStarDelays[n] / maxDelay;
      if (strategy === "frequent") weights[n] = 0.6 + fRatio;
      else if (strategy === "overdue") weights[n] = 0.6 + dRatio;
      else if (strategy === "smart") weights[n] = 0.55 + 0.4 * fRatio + 0.65 * dRatio;
      else weights[n] = 0.6 + 0.5 * fRatio + 0.5 * dRatio;
    }
  }

  // Avoid repeating last draw's SuperStar and prefer unused SuperStars in same batch
  for (let attempt = 0; attempt < 150; attempt += 1) {
    let total = 0;
    for (let n = 1; n <= 90; n += 1) {
      if (n === latestSS) continue;
      if (attempt < 100 && usedSuperStars.has(n)) continue;
      total += weights[n];
    }
    let target = rng() * total;
    for (let n = 1; n <= 90; n += 1) {
      if (n === latestSS) continue;
      if (attempt < 100 && usedSuperStars.has(n)) continue;
      target -= weights[n];
      if (target <= 0) {
        usedSuperStars.add(n);
        return n;
      }
    }
  }

  const fallback = 1 + Math.floor(rng() * 90);
  usedSuperStars.add(fallback);
  return fallback;
}

function pickCandidateForLine(
  pool: number[],
  weights: number[],
  index: HistoricalIndex,
  rules: RulesConfig,
  acceptedNums: number[][],
  maxAttempts: number,
  optimizeLift: boolean,
  rng: () => number,
  batchOverlapOverride?: number
): number[] | null {
  if (pool.length < 6) return null;

  if (pool.length === 6) {
    const exact = [...pool].sort((a, b) => a - b);
    return validateCandidate(exact, index, rules, acceptedNums, batchOverlapOverride).valid
      ? exact
      : null;
  }

  let bestCand: number[] | null = null;
  let bestLift = -1;
  let validFound = 0;
  let extraAttempts = 0;
  const maxValidSample = optimizeLift && index.totalDraws >= 100 ? 3 : 1;
  const extraBudget = 120;

  for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
    if (validFound > 0) {
      extraAttempts += 1;
      if (extraAttempts > extraBudget) break;
    }

    const cand = sampleWeightedSixFromPool(pool, weights, rng);
    if (!validateCandidate(cand, index, rules, acceptedNums, batchOverlapOverride).valid) {
      continue;
    }

    if (maxValidSample === 1) {
      return cand;
    }

    const { avgLift } = computeLinePairLiftStats(cand, index.pairLift);
    if (bestCand === null || avgLift > bestLift) {
      bestCand = cand;
      bestLift = avgLift;
    }
    validFound += 1;
    if (validFound >= maxValidSample) {
      break;
    }
  }

  return bestCand;
}

function recordLineUsage(line: number[], usageCount: Uint8Array): void {
  for (let i = 0; i < line.length; i += 1) {
    usageCount[line[i]] += 1;
  }
}

function buildUsageAdjustedWeights(baseWeights: number[], usageCount: Uint8Array, penalty: number): number[] {
  const adjusted = new Array<number>(91).fill(1);
  for (let n = 1; n <= 90; n += 1) {
    adjusted[n] = baseWeights[n] / (1 + penalty * usageCount[n]);
  }
  return adjusted;
}

function computeBatchCoverageStats(lines: number[][]): {
  uniqueNumbersCovered: number;
  coveragePct: number;
  maxIntraBatchOverlap: number;
} {
  const seen = new Uint8Array(91);
  let uniqueNumbersCovered = 0;
  for (const line of lines) {
    for (const n of line) {
      if (!seen[n]) {
        seen[n] = 1;
        uniqueNumbersCovered += 1;
      }
    }
  }

  let maxIntraBatchOverlap = 0;
  for (let i = 0; i < lines.length; i += 1) {
    for (let j = i + 1; j < lines.length; j += 1) {
      const ov = countOverlapSorted(lines[i], lines[j]);
      if (ov > maxIntraBatchOverlap) maxIntraBatchOverlap = ov;
    }
  }

  return {
    uniqueNumbersCovered,
    coveragePct: Number(((uniqueNumbersCovered / 90) * 100).toFixed(1)),
    maxIntraBatchOverlap,
  };
}

/**
 * Generates 2..100 statistically filtered SuperEnalotto lines honoring all active rules.
 */
export function generateSestine(
  index: HistoricalIndex,
  options: GenerateOptions,
  rng: () => number = Math.random
): GenerationResult {
  const t0 = performance.now();
  const count = Math.max(2, Math.min(100, Math.floor(options.count)));
  const coverageMode: CoverageMode = options.coverageMode ?? "standard";
  const baseWeights = buildNumberWeights(index, options.strategy);
  const optimizeLift = options.strategy === "smart" || options.rules.enabled.R31;

  const activeRuleCount = Object.values(options.rules.enabled).filter(Boolean).length;
  let acceptedNums: number[][] = [];
  const usedSuperStars = new Set<number>();
  let relaxedBatchOverlap = false;

  if (coverageMode === "disjoint" && count <= 15) {
    // Attempt up to 3 full batch restarts to achieve strict 0-overlap disjoint lines
    let completed = false;
    for (let batchTry = 0; batchTry < 3 && !completed; batchTry += 1) {
      const candidateBatch: number[][] = [];
      const usage = new Uint8Array(91);
      let failed = false;

      for (let i = 0; i < count; i += 1) {
        const unusedPool: number[] = [];
        for (let n = 1; n <= 90; n += 1) {
          if (usage[n] === 0) unusedPool.push(n);
        }

        const chosen = pickCandidateForLine(
          unusedPool,
          baseWeights,
          index,
          options.rules,
          candidateBatch,
          5_000,
          optimizeLift,
          rng,
          0
        );

        if (!chosen) {
          failed = true;
          break;
        }
        candidateBatch.push(chosen);
        recordLineUsage(chosen, usage);
      }

      if (!failed) {
        acceptedNums = candidateBatch;
        completed = true;
      } else if (batchTry === 2) {
        // Partial progress will be finished below with graceful overlap relaxation
        acceptedNums = candidateBatch;
      }
    }

    if (!completed) {
      relaxedBatchOverlap = true;
      const usage = new Uint8Array(91);
      for (const line of acceptedNums) recordLineUsage(line, usage);

      for (let i = acceptedNums.length; i < count; i += 1) {
        const dynWeights = buildUsageAdjustedWeights(baseWeights, usage, 8);
        let chosen = pickCandidateForLine(
          ALL_NUMBERS_POOL,
          dynWeights,
          index,
          options.rules,
          acceptedNums,
          10_000,
          optimizeLift,
          rng,
          1
        );
        if (!chosen) {
          chosen = pickCandidateForLine(
            ALL_NUMBERS_POOL,
            dynWeights,
            index,
            options.rules,
            acceptedNums,
            14_000,
            optimizeLift,
            rng,
            2
          );
        }
        if (!chosen) {
          chosen = pickCandidateForLine(
            ALL_NUMBERS_POOL,
            dynWeights,
            index,
            options.rules,
            acceptedNums,
            14_000,
            optimizeLift,
            rng,
            3
          );
        }
        if (!chosen) {
          throw new Error(
            "Impossibile trovare una combinazione valida con i vincoli personalizzati attuali. Prova ad allentare una soglia."
          );
        }
        acceptedNums.push(chosen);
        recordLineUsage(chosen, usage);
      }
    }
  } else {
    const usage = new Uint8Array(91);
    const MAX_ATTEMPTS_STRICT = 18_000;
    const MAX_ATTEMPTS_RELAXED = 18_000;

    for (let i = 0; i < count; i += 1) {
      const weights =
        coverageMode === "disjoint" ? buildUsageAdjustedWeights(baseWeights, usage, 4) : baseWeights;
      const initialOverlapOverride =
        coverageMode === "disjoint" && count <= 25 && options.rules.enabled.R05 ? 1 : undefined;

      let chosen = pickCandidateForLine(
        ALL_NUMBERS_POOL,
        weights,
        index,
        options.rules,
        acceptedNums,
        MAX_ATTEMPTS_STRICT,
        optimizeLift,
        rng,
        initialOverlapOverride
      );

      if (!chosen && coverageMode === "disjoint" && initialOverlapOverride === 1) {
        chosen = pickCandidateForLine(
          ALL_NUMBERS_POOL,
          weights,
          index,
          options.rules,
          acceptedNums,
          MAX_ATTEMPTS_RELAXED,
          optimizeLift,
          rng,
          2
        );
      }

      if (!chosen && options.rules.enabled.R05 && options.rules.maxBatchOverlap < 3) {
        relaxedBatchOverlap = true;
        chosen = pickCandidateForLine(
          ALL_NUMBERS_POOL,
          weights,
          index,
          options.rules,
          acceptedNums,
          MAX_ATTEMPTS_RELAXED,
          optimizeLift,
          rng,
          3
        );
      }

      if (!chosen) {
        throw new Error(
          "Impossibile trovare una combinazione valida con i vincoli personalizzati attuali. Prova ad allentare una soglia."
        );
      }

      acceptedNums.push(chosen);
      recordLineUsage(chosen, usage);
    }
  }

  const coverageStats = computeBatchCoverageStats(acceptedNums);
  const lines: GeneratedLine[] = acceptedNums.map((numbers) => ({
    numbers,
    superStar: options.includeSuperStar
      ? pickSuperStar(index, options.strategy, usedSuperStars, rng)
      : null,
    metrics: computeLineMetrics(numbers, index),
    passedRulesCount: activeRuleCount,
    totalActiveRulesCount: activeRuleCount,
  }));

  return {
    lines,
    profileId: options.rules.profileId,
    strategy: options.strategy,
    coverageMode,
    includeSuperStar: options.includeSuperStar,
    relaxedBatchOverlap,
    uniqueNumbersCovered: coverageStats.uniqueNumbersCovered,
    coveragePct: coverageStats.coveragePct,
    maxIntraBatchOverlap: coverageStats.maxIntraBatchOverlap,
    durationMs: Math.max(1, Math.round(performance.now() - t0)),
    archiveCount: index.totalDraws,
    latestDrawDate: index.latestDraw?.dateDisplay ?? null,
  };
}
