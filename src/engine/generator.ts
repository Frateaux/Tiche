import { encode4, encode5, type HistoricalIndex } from "./historicalIndex";
import { validateCandidate } from "./rules";
import type {
  GeneratedLine,
  GenerationResult,
  GenerationStrategy,
  LineMetrics,
  RulesConfig,
} from "./types";

export interface GenerateOptions {
  count: number; // 2..100
  strategy: GenerationStrategy;
  includeSuperStar: boolean;
  rules: RulesConfig;
}

function buildNumberWeights(index: HistoricalIndex, strategy: GenerationStrategy): number[] {
  const weights = new Array<number>(91).fill(1);
  if (strategy === "uniform" || index.totalDraws === 0) {
    return weights;
  }

  const avgFreq = (index.totalDraws * 6) / 90;
  const maxDelay = Math.max(1, ...index.delays.slice(1));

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

function sampleWeightedSix(weights: number[], rng: () => number): number[] {
  const available = new Int8Array(90);
  const availWeights = new Float64Array(90);
  let totalWeight = 0;

  for (let i = 0; i < 90; i += 1) {
    const num = i + 1;
    available[i] = num;
    const w = weights[num];
    availWeights[i] = w;
    totalWeight += w;
  }

  let remainingLen = 90;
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
  const weights = buildNumberWeights(index, options.strategy);

  const activeRuleCount = Object.values(options.rules.enabled).filter(Boolean).length;
  const acceptedNums: number[][] = [];
  const usedSuperStars = new Set<number>();
  let relaxedBatchOverlap = false;

  const MAX_ATTEMPTS_STRICT = 18_000;
  const MAX_ATTEMPTS_RELAXED = 18_000;

  for (let i = 0; i < count; i += 1) {
    let chosen: number[] | null = null;

    for (let attempt = 0; attempt < MAX_ATTEMPTS_STRICT; attempt += 1) {
      const cand = sampleWeightedSix(weights, rng);
      if (validateCandidate(cand, index, options.rules, acceptedNums).valid) {
        chosen = cand;
        break;
      }
    }

    if (!chosen && options.rules.enabled.R05 && options.rules.maxBatchOverlap < 3) {
      relaxedBatchOverlap = true;
      for (let attempt = 0; attempt < MAX_ATTEMPTS_RELAXED; attempt += 1) {
        const cand = sampleWeightedSix(weights, rng);
        if (validateCandidate(cand, index, options.rules, acceptedNums, 3).valid) {
          chosen = cand;
          break;
        }
      }
    }

    if (!chosen) {
      throw new Error(
        "Impossibile trovare una combinazione valida con i vincoli personalizzati attuali. Prova ad allentare una soglia."
      );
    }

    acceptedNums.push(chosen);
  }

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
    includeSuperStar: options.includeSuperStar,
    relaxedBatchOverlap,
    durationMs: Math.max(1, Math.round(performance.now() - t0)),
    archiveCount: index.totalDraws,
    latestDrawDate: index.latestDraw?.dateDisplay ?? null,
  };
}
