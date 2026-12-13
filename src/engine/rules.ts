import {
  TOTAL_COMBINATIONS,
  encode4,
  encode5,
  encode6,
  type HistoricalIndex,
} from "./historicalIndex";
import type {
  CombinationSpaceEstimate,
  ProfileId,
  RuleDefinition,
  RuleEvaluationDetail,
  RuleId,
  RulesConfig,
} from "./types";

const GEMELLI = new Set([11, 22, 33, 44, 55, 66, 77, 88]);
const PRIMES = new Set([
  2, 3, 5, 7, 11, 13, 17, 19, 23, 29, 31, 37, 41, 43, 47, 53, 59, 61, 67, 71, 73, 79, 83, 89,
]);

const VERTIBILE_PARTNER = new Int8Array(91);
for (let a = 1; a <= 89; a += 1) {
  if (a % 10 === 0 || a % 11 === 0) continue;
  const b = a < 10 ? a * 10 : (a % 10) * 10 + Math.floor(a / 10);
  if (a < b && b <= 90) {
    VERTIBILE_PARTNER[a] = b;
  }
}

const DECINA = new Int8Array(91);
const TRENTINA = new Int8Array(91);
const CADENZA = new Int8Array(91);
const FIGURA = new Int8Array(91);
const IS_EVEN = new Uint8Array(91);
const IS_LOW = new Uint8Array(91);
const IS_LE31 = new Uint8Array(91);
const IS_GEMELLO = new Uint8Array(91);
const IS_PRIME = new Uint8Array(91);
const IS_M3 = new Uint8Array(91);
const IS_M5 = new Uint8Array(91);

for (let i = 1; i <= 90; i += 1) {
  DECINA[i] = Math.floor((i - 1) / 10);
  TRENTINA[i] = Math.floor((i - 1) / 30);
  CADENZA[i] = i % 10;
  FIGURA[i] = (i - 1) % 9;
  IS_EVEN[i] = i % 2 === 0 ? 1 : 0;
  IS_LOW[i] = i <= 45 ? 1 : 0;
  IS_LE31[i] = i <= 31 ? 1 : 0;
  IS_GEMELLO[i] = GEMELLI.has(i) ? 1 : 0;
  IS_PRIME[i] = PRIMES.has(i) ? 1 : 0;
  IS_M3[i] = i % 3 === 0 ? 1 : 0;
  IS_M5[i] = i % 5 === 0 ? 1 : 0;
}

export const RULE_DEFINITIONS: RuleDefinition[] = [
  { id: "R01", name: "No Doppioni Storici", category: "history", shortDesc: "Esclude tutte le sestine già uscite in archivio.", historicalCoverage: "100%" },
  { id: "R02", name: "No Cinquine Storiche", category: "history", shortDesc: "Massimo 4 numeri in comune con qualsiasi concorso passato.", historicalCoverage: "99,82%" },
  { id: "R03", name: "No Sestine Ombra (±1)", category: "history", shortDesc: "Vieta le sestine storiche traslate di +1 o -1 (anche 1↔90).", historicalCoverage: "100%" },
  { id: "R04", name: "Limite Ripetizioni Ultimo Concorso", category: "history", shortDesc: "Massimo 2 numeri in comune con l'estrazione più recente.", historicalCoverage: "99,64%" },
  { id: "R05", name: "Diversificazione Intra-Giocata", category: "history", shortDesc: "Massimo 2 numeri in comune (o 0 ripetizioni in Copertura Massima).", historicalCoverage: "Ottimale" },
  { id: "R23", name: "No Quartine Storiche (20 anni)", category: "history", shortDesc: "Massimo 3 numeri in comune con qualsiasi estrazione storica.", historicalCoverage: "57% univ." },
  { id: "R24", name: "No Terzine dell'Ultimo Mese", category: "history", shortDesc: "Massimo 2 numeri in comune con gli ultimi 12 concorsi.", historicalCoverage: "95,9%" },

  { id: "R06", name: "Max 2 Consecutivi di Fila", category: "geometry", shortDesc: "Vieta terzine o sequenze superiori consecutive (es. 4-5-6).", historicalCoverage: "98,5%" },
  { id: "R07", name: "Max 2 Coppie Consecutive", category: "geometry", shortDesc: "Vieta 3 coppie consecutive nella stessa sestina.", historicalCoverage: "99,70%" },
  { id: "R08", name: "Somma Totale Bilanciata", category: "geometry", shortDesc: "Somma dei 6 numeri nella fascia 140–410 (mediana 276).", historicalCoverage: "97,5%" },
  { id: "R09", name: "Ampiezza Minima (Spread)", category: "geometry", shortDesc: "Distanza N6 - N1 almeno 35.", historicalCoverage: "97,5%" },
  { id: "R10", name: "Salto Interno Massimo", category: "geometry", shortDesc: "Distanza massima tra due estratti adiacenti ≤ 55.", historicalCoverage: "98,5%" },
  { id: "R27", name: "Limite Consecutivi Stretto", category: "geometry", shortDesc: "Al massimo 1 coppia consecutiva (0 nel Nucleo Puro).", historicalCoverage: "96,6%" },
  { id: "R28", name: "Somma Gaussiana Centrale", category: "geometry", shortDesc: "Somma nel cuore centrale (185–360, o 200–346 Nucleo Puro).", historicalCoverage: "84,5%" },
  { id: "R29", name: "Dispersione & Estremi Armonici", category: "geometry", shortDesc: "Deviazione standard 16.0–31.5 con N1 ≤ 30 e N6 ≥ 61.", historicalCoverage: "79,0%" },
  { id: "R32", name: "Corridoi Posizionali N1–N6", category: "geometry", shortDesc: "Vincola tutte e 6 le posizioni ordinate nelle rispettive fasce percentili storiche.", historicalCoverage: "71,6%" },

  { id: "R11", name: "Mix Pari / Dispari", category: "distribution", shortDesc: "Equilibrio pari/dispari (1–5 o 2–4 nei profili rigorosi).", historicalCoverage: "96,9%" },
  { id: "R12", name: "Mix Bassi (1–45) / Alti (46–90)", category: "distribution", shortDesc: "Equilibrio numeri bassi/alti (1–5 o 2–4 nei profili rigorosi).", historicalCoverage: "97,5%" },
  { id: "R13", name: "Limite Stessa Decina", category: "distribution", shortDesc: "Massimo 3 numeri nella stessa decina (1–10 .. 81–90).", historicalCoverage: "98,94%" },
  { id: "R14", name: "Limite Stessa Trentina", category: "distribution", shortDesc: "Massimo 4 numeri in una singola fascia da 30 numeri.", historicalCoverage: "95,5%" },
  { id: "R25", name: "Copertura Tutte le 3 Trentine", category: "distribution", shortDesc: "Almeno 1 e massimo 3 numeri in ciascuna trentina (1-30/31-60/61-90).", historicalCoverage: "64,6%" },
  { id: "R26", name: "Decine Distinte Minime", category: "distribution", shortDesc: "Almeno 4 decine distinte (5 nel Nucleo Puro).", historicalCoverage: "93,0%" },

  { id: "R15", name: "Limite Stessa Cadenza", category: "patterns", shortDesc: "Massimo 3 numeri con la stessa cifra finale (≥5 nel Nucleo Puro).", historicalCoverage: "99,48%" },
  { id: "R16", name: "Limite Numeri Gemelli", category: "patterns", shortDesc: "Massimo 2 numeri gemelli (11, 22, ..., 88).", historicalCoverage: "99,09%" },
  { id: "R17", name: "No Progressioni Aritmetiche", category: "patterns", shortDesc: "Vieta 4+ numeri equidistanti a passo costante.", historicalCoverage: "98,94%" },
  { id: "R18", name: "Anti-Compleanno / Calendario", category: "patterns", shortDesc: "Massimo 4 numeri ≤ 31 per evitare combinazioni affollate.", historicalCoverage: "98,51%" },
  { id: "R19", name: "Limite Stessa Figura (mod 9)", category: "patterns", shortDesc: "Massimo 3 numeri con la stessa figura (≥5 nel Nucleo Puro).", historicalCoverage: "99,03%" },
  { id: "R20", name: "Limite Simmetrici a Somma 91", category: "patterns", shortDesc: "Massimo 1 coppia speculare tipo 1-90 o 45-46.", historicalCoverage: "99,42%" },
  { id: "R21", name: "Limite Numeri Vertibili", category: "patterns", shortDesc: "Massimo 1 coppia a cifre invertite (es. 12-21, 37-73).", historicalCoverage: "99,61%" },
  { id: "R22", name: "Anti-Tabellina & Numeri Primi", category: "patterns", shortDesc: "Max 4 numeri primi, max 4 multipli di 3, max 3 multipli di 5.", historicalCoverage: "98,3%" },
  { id: "R30", name: "Mix Dinamico Caldi / Freddi", category: "patterns", shortDesc: "1–4 numeri usciti negli ultimi 10 concorsi e max 2 ritardatari >30.", historicalCoverage: "87,0%" },
  { id: "R31", name: "Affinità Coppie Storiche (Lift)", category: "patterns", shortDesc: "Esclude sestine con ambi storicamente freddi e richiede affinità media positiva.", historicalCoverage: "~90%" },
];

export const ALL_RULE_IDS: RuleId[] = RULE_DEFINITIONS.map((r) => r.id);

export const PROFILE_META: Record<
  Exclude<ProfileId, "custom">,
  { label: string; tagline: string; approxRemaining: string; approxEliminatedPct: string }
> = {
  standard: {
    label: "Standard",
    tagline: "22 regole base bilanciate",
    approxRemaining: "~507,1M",
    approxEliminatedPct: "18,5%",
  },
  rigorous: {
    label: "Rigoroso",
    tagline: "Pari/Bassi 2–4 + No Quartine",
    approxRemaining: "~266,3M",
    approxEliminatedPct: "57,2%",
  },
  ultra_rigorous: {
    label: "Ultra-Rigoroso",
    tagline: "Tutte le 32 regole attive (Default)",
    approxRemaining: "~121,9M",
    approxEliminatedPct: "80,4%",
  },
  hyper_selective: {
    label: "Iper-Selettivo",
    tagline: "Nucleo Puro: 0 consec., ≥5 dec/cad/fig",
    approxRemaining: "~21,1M",
    approxEliminatedPct: "96,6%",
  },
};

function makeEnabledMap(enabledList: RuleId[]): Record<RuleId, boolean> {
  const map = {} as Record<RuleId, boolean>;
  for (const id of ALL_RULE_IDS) {
    map[id] = enabledList.includes(id);
  }
  return map;
}

const BASE_22_IDS: RuleId[] = [
  "R01", "R02", "R03", "R04", "R05", "R06", "R07", "R08", "R09", "R10", "R11",
  "R12", "R13", "R14", "R15", "R16", "R17", "R18", "R19", "R20", "R21", "R22",
];

export function createProfileConfig(profileId: Exclude<ProfileId, "custom">): RulesConfig {
  const base: RulesConfig = {
    profileId,
    enabled: makeEnabledMap(BASE_22_IDS),
    maxConsecPairs: 2,
    sumMin: 140,
    sumMax: 410,
    minSpread: 35,
    maxAdjacentGap: 55,
    evenMin: 1,
    evenMax: 5,
    lowMin: 1,
    lowMax: 5,
    maxPerDecina: 3,
    maxPerTrentina: 4,
    requireAll3Trentine: false,
    minDistinctDecine: 1,
    maxSameCadenza: 3,
    minDistinctCadenze: 1,
    maxGemelli: 2,
    maxBirthdayLe31: 4,
    maxSameFigura: 3,
    minDistinctFigure: 1,
    maxSymmetric91Pairs: 1,
    maxVertibiliPairs: 1,
    maxPrimes: 4,
    maxMult3: 4,
    maxMult5: 3,
    recentMonthsDrawsCount: 12,
    stdDevMin: 16.0,
    stdDevMax: 31.5,
    firstMax: 30,
    lastMin: 61,
    recent10Min: 1,
    recent10Max: 4,
    maxColdOver30: 2,
    maxBatchOverlap: 2,
    minAvgPairLift: 0.9,
    maxColdPairs: 2,
    positionCorridorStrictness: "p5_95",
  };

  if (profileId === "standard") {
    return base;
  }

  if (profileId === "rigorous") {
    return {
      ...base,
      enabled: makeEnabledMap([...BASE_22_IDS, "R23"]),
      evenMin: 2,
      evenMax: 4,
      lowMin: 2,
      lowMax: 4,
    };
  }

  if (profileId === "ultra_rigorous") {
    return {
      ...base,
      enabled: makeEnabledMap(ALL_RULE_IDS),
      evenMin: 2,
      evenMax: 4,
      lowMin: 2,
      lowMax: 4,
      maxConsecPairs: 1,
      sumMin: 185,
      sumMax: 360,
      maxPerTrentina: 3,
      requireAll3Trentine: true,
      minDistinctDecine: 4,
      minAvgPairLift: 0.9,
      maxColdPairs: 2,
      positionCorridorStrictness: "p5_95",
    };
  }

  // hyper_selective (Nucleo Puro)
  return {
    ...base,
    enabled: makeEnabledMap(ALL_RULE_IDS),
    evenMin: 2,
    evenMax: 4,
    lowMin: 2,
    lowMax: 4,
    maxConsecPairs: 0,
    sumMin: 200,
    sumMax: 346,
    maxPerTrentina: 3,
    requireAll3Trentine: true,
    minDistinctDecine: 5,
    minDistinctCadenze: 5,
    minDistinctFigure: 5,
    minAvgPairLift: 0.94,
    maxColdPairs: 1,
    positionCorridorStrictness: "p5_95",
  };
}

/**
 * Safely normalizes stored/legacy RulesConfig objects (e.g. upgrading 30-rule configs to 32 rules).
 */
export function normalizeRulesConfig(raw: Partial<RulesConfig> | null | undefined): RulesConfig {
  const validProfile =
    raw?.profileId &&
    (raw.profileId === "standard" ||
      raw.profileId === "rigorous" ||
      raw.profileId === "ultra_rigorous" ||
      raw.profileId === "hyper_selective")
      ? raw.profileId
      : "ultra_rigorous";

  const base = createProfileConfig(validProfile);
  if (!raw) return base;

  const enabled = { ...base.enabled };
  if (raw.enabled) {
    for (const id of ALL_RULE_IDS) {
      if (typeof raw.enabled[id] === "boolean") {
        enabled[id] = raw.enabled[id];
      }
    }
  }

  return {
    ...base,
    ...raw,
    profileId: raw.profileId ?? base.profileId,
    enabled,
  };
}

export function computeLinePairLiftStats(
  s: number[],
  pairLift: Float32Array
): { avgLift: number; coldCount: number } {
  let sum = 0;
  let coldCount = 0;
  for (let i = 0; i < 5; i += 1) {
    const baseOffset = s[i] * 91;
    for (let j = i + 1; j < 6; j += 1) {
      const lift = pairLift[baseOffset + s[j]];
      sum += lift;
      if (lift < 0.6) coldCount += 1;
    }
  }
  return { avgLift: sum / 15, coldCount };
}

export function countOverlapSorted(a: number[], b: number[]): number {
  let i = 0;
  let j = 0;
  let matches = 0;
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) {
      matches += 1;
      i += 1;
      j += 1;
    } else if (a[i] < b[j]) {
      i += 1;
    } else {
      j += 1;
    }
  }
  return matches;
}

function hasArithmeticProgression4(s: number[]): boolean {
  for (let i = 0; i < 3; i += 1) {
    const si = s[i];
    for (let j = i + 1; j < 4; j += 1) {
      const step = s[j] - si;
      const t1 = s[j] + step;
      const t2 = t1 + step;
      let hasT1 = false;
      let hasT2 = false;
      for (let k = j + 1; k < 6; k += 1) {
        if (s[k] === t1) hasT1 = true;
        else if (s[k] === t2) hasT2 = true;
      }
      if (hasT1 && hasT2) return true;
    }
  }
  return false;
}

function hasHistorical5(s: number[], hist5Set: Set<number>): boolean {
  const [a, b, c, d, e, f] = s;
  return (
    hist5Set.has(encode5(b, c, d, e, f)) ||
    hist5Set.has(encode5(a, c, d, e, f)) ||
    hist5Set.has(encode5(a, b, d, e, f)) ||
    hist5Set.has(encode5(a, b, c, e, f)) ||
    hist5Set.has(encode5(a, b, c, d, f)) ||
    hist5Set.has(encode5(a, b, c, d, e))
  );
}

function hasHistorical4(s: number[], hist4Set: Set<number>): boolean {
  for (let i = 0; i < 3; i += 1) {
    for (let j = i + 1; j < 4; j += 1) {
      for (let k = j + 1; k < 5; k += 1) {
        for (let l = k + 1; l < 6; l += 1) {
          if (hist4Set.has(encode4(s[i], s[j], s[k], s[l]))) {
            return true;
          }
        }
      }
    }
  }
  return false;
}

function containsValue(s: number[], target: number): boolean {
  return (
    s[0] === target ||
    s[1] === target ||
    s[2] === target ||
    s[3] === target ||
    s[4] === target ||
    s[5] === target
  );
}

/**
 * Fast short-circuit validation of a sorted 6-number candidate against active rules.
 */
export function validateCandidate(
  s: number[],
  index: HistoricalIndex,
  config: RulesConfig,
  existingBatch?: number[][],
  batchOverlapLimitOverride?: number
): { valid: boolean; failedRule?: RuleId } {
  const en = config.enabled;
  const a = s[0];
  const b = s[1];
  const c = s[2];
  const d = s[3];
  const e = s[4];
  const f = s[5];

  const d1 = b - a;
  const d2 = c - b;
  const d3 = d - c;
  const d4 = e - d;
  const d5 = f - e;

  if (en.R06) {
    if (
      (d1 === 1 && d2 === 1) ||
      (d2 === 1 && d3 === 1) ||
      (d3 === 1 && d4 === 1) ||
      (d4 === 1 && d5 === 1)
    ) {
      return { valid: false, failedRule: "R06" };
    }
  }

  const consecPairs =
    (d1 === 1 ? 1 : 0) +
    (d2 === 1 ? 1 : 0) +
    (d3 === 1 ? 1 : 0) +
    (d4 === 1 ? 1 : 0) +
    (d5 === 1 ? 1 : 0);

  if (en.R27) {
    if (consecPairs > config.maxConsecPairs) return { valid: false, failedRule: "R27" };
  } else if (en.R07) {
    if (consecPairs > 2) return { valid: false, failedRule: "R07" };
  }

  const sum = a + b + c + d + e + f;
  if (en.R28) {
    if (sum < config.sumMin || sum > config.sumMax) return { valid: false, failedRule: "R28" };
  } else if (en.R08) {
    if (sum < 140 || sum > 410) return { valid: false, failedRule: "R08" };
  }

  if (en.R09 && f - a < config.minSpread) {
    return { valid: false, failedRule: "R09" };
  }

  if (en.R10) {
    const maxGap = Math.max(d1, d2, d3, d4, d5);
    if (maxGap > config.maxAdjacentGap) return { valid: false, failedRule: "R10" };
  }

  if (en.R11) {
    const evens = IS_EVEN[a] + IS_EVEN[b] + IS_EVEN[c] + IS_EVEN[d] + IS_EVEN[e] + IS_EVEN[f];
    if (evens < config.evenMin || evens > config.evenMax) {
      return { valid: false, failedRule: "R11" };
    }
  }

  if (en.R12) {
    const lows = IS_LOW[a] + IS_LOW[b] + IS_LOW[c] + IS_LOW[d] + IS_LOW[e] + IS_LOW[f];
    if (lows < config.lowMin || lows > config.lowMax) {
      return { valid: false, failedRule: "R12" };
    }
  }

  if (en.R13 || en.R26) {
    const decCounts = [0, 0, 0, 0, 0, 0, 0, 0, 0];
    decCounts[DECINA[a]] += 1;
    decCounts[DECINA[b]] += 1;
    decCounts[DECINA[c]] += 1;
    decCounts[DECINA[d]] += 1;
    decCounts[DECINA[e]] += 1;
    decCounts[DECINA[f]] += 1;
    let maxDec = 0;
    let distinctDec = 0;
    for (let i = 0; i < 9; i += 1) {
      if (decCounts[i] > 0) distinctDec += 1;
      if (decCounts[i] > maxDec) maxDec = decCounts[i];
    }
    if (en.R13 && maxDec > config.maxPerDecina) return { valid: false, failedRule: "R13" };
    if (en.R26 && distinctDec < config.minDistinctDecine) return { valid: false, failedRule: "R26" };
  }

  if (en.R14 || en.R25) {
    const tCounts = [0, 0, 0];
    tCounts[TRENTINA[a]] += 1;
    tCounts[TRENTINA[b]] += 1;
    tCounts[TRENTINA[c]] += 1;
    tCounts[TRENTINA[d]] += 1;
    tCounts[TRENTINA[e]] += 1;
    tCounts[TRENTINA[f]] += 1;
    const maxT = Math.max(tCounts[0], tCounts[1], tCounts[2]);
    if (en.R25) {
      if (tCounts[0] === 0 || tCounts[1] === 0 || tCounts[2] === 0 || maxT > config.maxPerTrentina) {
        return { valid: false, failedRule: "R25" };
      }
    } else if (en.R14 && maxT > 4) {
      return { valid: false, failedRule: "R14" };
    }
  }

  if (en.R15) {
    const cadCounts = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
    cadCounts[CADENZA[a]] += 1;
    cadCounts[CADENZA[b]] += 1;
    cadCounts[CADENZA[c]] += 1;
    cadCounts[CADENZA[d]] += 1;
    cadCounts[CADENZA[e]] += 1;
    cadCounts[CADENZA[f]] += 1;
    let maxCad = 0;
    let distinctCad = 0;
    for (let i = 0; i < 10; i += 1) {
      if (cadCounts[i] > 0) distinctCad += 1;
      if (cadCounts[i] > maxCad) maxCad = cadCounts[i];
    }
    if (maxCad > config.maxSameCadenza || distinctCad < config.minDistinctCadenze) {
      return { valid: false, failedRule: "R15" };
    }
  }

  if (en.R16) {
    const gem = IS_GEMELLO[a] + IS_GEMELLO[b] + IS_GEMELLO[c] + IS_GEMELLO[d] + IS_GEMELLO[e] + IS_GEMELLO[f];
    if (gem > config.maxGemelli) return { valid: false, failedRule: "R16" };
  }

  if (en.R17 && hasArithmeticProgression4(s)) {
    return { valid: false, failedRule: "R17" };
  }

  if (en.R18) {
    const le31 = IS_LE31[a] + IS_LE31[b] + IS_LE31[c] + IS_LE31[d] + IS_LE31[e] + IS_LE31[f];
    if (le31 > config.maxBirthdayLe31) return { valid: false, failedRule: "R18" };
  }

  if (en.R19) {
    const figCounts = [0, 0, 0, 0, 0, 0, 0, 0, 0];
    figCounts[FIGURA[a]] += 1;
    figCounts[FIGURA[b]] += 1;
    figCounts[FIGURA[c]] += 1;
    figCounts[FIGURA[d]] += 1;
    figCounts[FIGURA[e]] += 1;
    figCounts[FIGURA[f]] += 1;
    let maxFig = 0;
    let distinctFig = 0;
    for (let i = 0; i < 9; i += 1) {
      if (figCounts[i] > 0) distinctFig += 1;
      if (figCounts[i] > maxFig) maxFig = figCounts[i];
    }
    if (maxFig > config.maxSameFigura || distinctFig < config.minDistinctFigure) {
      return { valid: false, failedRule: "R19" };
    }
  }

  if (en.R20) {
    let sym = 0;
    if (a < 46 && containsValue(s, 91 - a)) sym += 1;
    if (b < 46 && containsValue(s, 91 - b)) sym += 1;
    if (c < 46 && containsValue(s, 91 - c)) sym += 1;
    if (d < 46 && containsValue(s, 91 - d)) sym += 1;
    if (e < 46 && containsValue(s, 91 - e)) sym += 1;
    if (sym > config.maxSymmetric91Pairs) return { valid: false, failedRule: "R20" };
  }

  if (en.R21) {
    let vert = 0;
    if (VERTIBILE_PARTNER[a] && containsValue(s, VERTIBILE_PARTNER[a])) vert += 1;
    if (VERTIBILE_PARTNER[b] && containsValue(s, VERTIBILE_PARTNER[b])) vert += 1;
    if (VERTIBILE_PARTNER[c] && containsValue(s, VERTIBILE_PARTNER[c])) vert += 1;
    if (VERTIBILE_PARTNER[d] && containsValue(s, VERTIBILE_PARTNER[d])) vert += 1;
    if (VERTIBILE_PARTNER[e] && containsValue(s, VERTIBILE_PARTNER[e])) vert += 1;
    if (vert > config.maxVertibiliPairs) return { valid: false, failedRule: "R21" };
  }

  if (en.R22) {
    const primes = IS_PRIME[a] + IS_PRIME[b] + IS_PRIME[c] + IS_PRIME[d] + IS_PRIME[e] + IS_PRIME[f];
    const m3 = IS_M3[a] + IS_M3[b] + IS_M3[c] + IS_M3[d] + IS_M3[e] + IS_M3[f];
    const m5 = IS_M5[a] + IS_M5[b] + IS_M5[c] + IS_M5[d] + IS_M5[e] + IS_M5[f];
    if (primes > config.maxPrimes || m3 > config.maxMult3 || m5 > config.maxMult5) {
      return { valid: false, failedRule: "R22" };
    }
  }

  if (en.R29) {
    if (a > config.firstMax || f < config.lastMin) return { valid: false, failedRule: "R29" };
    const mean = sum / 6;
    const variance =
      ((a - mean) ** 2 +
        (b - mean) ** 2 +
        (c - mean) ** 2 +
        (d - mean) ** 2 +
        (e - mean) ** 2 +
        (f - mean) ** 2) /
      6;
    const std = Math.sqrt(variance);
    if (std < config.stdDevMin || std > config.stdDevMax) {
      return { valid: false, failedRule: "R29" };
    }
  }

  if (en.R32) {
    const corridors =
      config.positionCorridorStrictness === "p8_92"
        ? index.positionCorridors8_92
        : index.positionCorridors5_95;
    for (let i = 0; i < 6; i += 1) {
      if (s[i] < corridors[i].min || s[i] > corridors[i].max) {
        return { valid: false, failedRule: "R32" };
      }
    }
  }

  // Dynamic & Historical checks (after cheap O(1) arithmetic checks)
  if (en.R30 && index.totalDraws >= 30) {
    const dl = index.delays;
    let rec10 = 0;
    let cold30 = 0;
    for (let i = 0; i < 6; i += 1) {
      const delay = dl[s[i]];
      if (delay <= 10) rec10 += 1;
      if (delay > 30) cold30 += 1;
    }
    if (rec10 < config.recent10Min || rec10 > config.recent10Max || cold30 > config.maxColdOver30) {
      return { valid: false, failedRule: "R30" };
    }
  }

  if (en.R31 && index.totalDraws >= 100) {
    const { avgLift, coldCount } = computeLinePairLiftStats(s, index.pairLift);
    if (avgLift < config.minAvgPairLift || coldCount > config.maxColdPairs) {
      return { valid: false, failedRule: "R31" };
    }
  }

  if (en.R04 && index.latestDraw) {
    const lm = index.latestNumbersMask;
    const overlapLast =
      (lm[a] ? 1 : 0) +
      (lm[b] ? 1 : 0) +
      (lm[c] ? 1 : 0) +
      (lm[d] ? 1 : 0) +
      (lm[e] ? 1 : 0) +
      (lm[f] ? 1 : 0);
    if (overlapLast > 2) return { valid: false, failedRule: "R04" };
  }

  if (en.R24 && index.recentDraws12.length > 0) {
    const limit = Math.min(config.recentMonthsDrawsCount, index.recentDraws12.length);
    for (let idx = 0; idx < limit; idx += 1) {
      const mask = index.recentDraws12[idx];
      const ov =
        (mask[a] ? 1 : 0) +
        (mask[b] ? 1 : 0) +
        (mask[c] ? 1 : 0) +
        (mask[d] ? 1 : 0) +
        (mask[e] ? 1 : 0) +
        (mask[f] ? 1 : 0);
      if (ov > 2) return { valid: false, failedRule: "R24" };
    }
  }

  const key6 = encode6(a, b, c, d, e, f);
  if (en.R01 && index.hist6Set.has(key6)) {
    return { valid: false, failedRule: "R01" };
  }

  if (en.R03 && index.ombraSet.has(key6)) {
    return { valid: false, failedRule: "R03" };
  }

  if (en.R02 && hasHistorical5(s, index.hist5Set)) {
    return { valid: false, failedRule: "R02" };
  }

  if (en.R23 && hasHistorical4(s, index.hist4Set)) {
    return { valid: false, failedRule: "R23" };
  }

  if (en.R05 && existingBatch && existingBatch.length > 0) {
    const limit = batchOverlapLimitOverride ?? config.maxBatchOverlap;
    for (let i = 0; i < existingBatch.length; i += 1) {
      if (countOverlapSorted(s, existingBatch[i]) > limit) {
        return { valid: false, failedRule: "R05" };
      }
    }
  }

  return { valid: true };
}

/**
 * Evaluates every single rule independently for diagnostics and unit tests.
 */
export function inspectCandidate(
  s: number[],
  index: HistoricalIndex,
  config: RulesConfig,
  existingBatch?: number[][]
): RuleEvaluationDetail[] {
  return RULE_DEFINITIONS.map((def) => {
    const enabled = config.enabled[def.id];
    if (!enabled) {
      return { id: def.id, name: def.name, enabled: false, passed: true };
    }
    const singleEnabled = {} as Record<RuleId, boolean>;
    for (const id of ALL_RULE_IDS) {
      singleEnabled[id] = id === def.id;
    }
    const isolatedConfig: RulesConfig = { ...config, enabled: singleEnabled };
    const res = validateCandidate(s, index, isolatedConfig, existingBatch);
    return {
      id: def.id,
      name: def.name,
      enabled: true,
      passed: res.valid,
      reason: res.valid ? undefined : `Violazione regola ${def.id}: ${def.name}`,
    };
  });
}

function sampleUniformSix(rng: () => number): number[] {
  // Partial Fisher-Yates over 1..90 (6 draws)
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
  picked.sort((x, y) => x - y);
  return picked;
}

/**
 * Estimates remaining and eliminated combinations out of 622,614,630 via deterministic Monte Carlo.
 */
export function estimateRemainingCombinations(
  index: HistoricalIndex,
  config: RulesConfig,
  sampleSize = 20_000
): CombinationSpaceEstimate {
  let state = 0x13579bdf;
  const rng = (): number => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 4294967296;
  };

  let passed = 0;
  for (let i = 0; i < sampleSize; i += 1) {
    const cand = sampleUniformSix(rng);
    if (validateCandidate(cand, index, config).valid) {
      passed += 1;
    }
  }

  const remainingRatio = passed / sampleSize;
  const remainingCount = Math.round(TOTAL_COMBINATIONS * remainingRatio);
  const eliminatedCount = TOTAL_COMBINATIONS - remainingCount;
  const remainingPct = Number((remainingRatio * 100).toFixed(2));
  const eliminatedPct = Number(((1 - remainingRatio) * 100).toFixed(2));

  return {
    totalUniverse: TOTAL_COMBINATIONS,
    remainingCount,
    eliminatedCount,
    remainingPct,
    eliminatedPct,
    sampleSize,
  };
}
