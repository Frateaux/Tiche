export type DrawSource = "snapshot" | "firestore" | "gemini_search" | "github_actions_gntn";

export interface DrawRecord {
  dateIso: string; // YYYY-MM-DD
  dateDisplay: string; // DD/MM/YYYY
  concorso: string | null;
  numbers: number[]; // 6 distinct ints sorted ascending 1..90
  jolly: number | null;
  superStar: number | null;
  source?: DrawSource;
  sourceUrl?: string;
}

export interface ArchiveSnapshotFile {
  generatedAt: string;
  count: number;
  latestDateIso: string | null;
  latestDateDisplay: string | null;
  draws: DrawRecord[];
}

export type ProfileId = "standard" | "rigorous" | "ultra_rigorous" | "hyper_selective" | "custom";

export type RuleId =
  | "R01"
  | "R02"
  | "R03"
  | "R04"
  | "R05"
  | "R06"
  | "R07"
  | "R08"
  | "R09"
  | "R10"
  | "R11"
  | "R12"
  | "R13"
  | "R14"
  | "R15"
  | "R16"
  | "R17"
  | "R18"
  | "R19"
  | "R20"
  | "R21"
  | "R22"
  | "R23"
  | "R24"
  | "R25"
  | "R26"
  | "R27"
  | "R28"
  | "R29"
  | "R30"
  | "R31"
  | "R32";

export type CoverageMode = "standard" | "disjoint";

export type RuleCategory = "history" | "geometry" | "distribution" | "patterns";

export interface RulesConfig {
  profileId: ProfileId;
  enabled: Record<RuleId, boolean>;
  maxConsecPairs: number; // R07 / R27 (2, 1, or 0)
  sumMin: number; // R08 / R28
  sumMax: number;
  minSpread: number; // R09 (default 35)
  maxAdjacentGap: number; // R10 (default 55)
  evenMin: number; // R11
  evenMax: number;
  lowMin: number; // R12 (numbers <= 45)
  lowMax: number;
  maxPerDecina: number; // R13 (default 3)
  maxPerTrentina: number; // R14 / R25 (4 or 3)
  requireAll3Trentine: boolean; // R25
  minDistinctDecine: number; // R26 (4 or 5)
  maxSameCadenza: number; // R15 (default 3)
  minDistinctCadenze: number; // R15 / Hyper-Core (1 or 5)
  maxGemelli: number; // R16 (default 2)
  maxBirthdayLe31: number; // R18 (default 4)
  maxSameFigura: number; // R19 (default 3)
  minDistinctFigure: number; // R19 / Hyper-Core (1 or 5)
  maxSymmetric91Pairs: number; // R20 (default 1)
  maxVertibiliPairs: number; // R21 (default 1)
  maxPrimes: number; // R22 (default 4)
  maxMult3: number; // R22 (default 4)
  maxMult5: number; // R22 (default 3)
  recentMonthsDrawsCount: number; // R24 (default 12)
  stdDevMin: number; // R29 (default 16.0)
  stdDevMax: number; // R29 (default 31.5)
  firstMax: number; // R29 (default 30)
  lastMin: number; // R29 (default 61)
  recent10Min: number; // R30 (default 1)
  recent10Max: number; // R30 (default 4)
  maxColdOver30: number; // R30 (default 2)
  maxBatchOverlap: number; // R05 (default 2)
  minAvgPairLift: number; // R31 (default 0.90)
  maxColdPairs: number; // R31 (default 1)
  positionCorridorStrictness: "p5_95" | "p8_92"; // R32 (default "p5_95")
}

export interface RuleDefinition {
  id: RuleId;
  name: string;
  category: RuleCategory;
  shortDesc: string;
  historicalCoverage: string;
}

export interface RuleEvaluationDetail {
  id: RuleId;
  name: string;
  enabled: boolean;
  passed: boolean;
  reason?: string;
}

export interface CombinationSpaceEstimate {
  totalUniverse: number;
  remainingCount: number;
  eliminatedCount: number;
  remainingPct: number;
  eliminatedPct: number;
  sampleSize: number;
}

export type GenerationStrategy = "uniform" | "frequent" | "overdue" | "mixed" | "smart";

export interface LineMetrics {
  sum: number;
  evenCount: number;
  oddCount: number;
  lowCount: number;
  highCount: number;
  spread: number;
  maxGap: number;
  distinctDecine: number;
  avgDelay: number;
  avgPairLift: number;
  maxHistoricalOverlap: number; // certified <= 3 or <= 4 depending on rules
}

export interface GeneratedLine {
  numbers: number[];
  superStar: number | null;
  metrics: LineMetrics;
  passedRulesCount: number;
  totalActiveRulesCount: number;
}

export interface GenerationResult {
  lines: GeneratedLine[];
  profileId: ProfileId;
  strategy: GenerationStrategy;
  coverageMode: CoverageMode;
  includeSuperStar: boolean;
  relaxedBatchOverlap: boolean;
  uniqueNumbersCovered: number;
  coveragePct: number;
  maxIntraBatchOverlap: number;
  durationMs: number;
  archiveCount: number;
  latestDrawDate: string | null;
}

export interface SavedPlayBatch {
  id: string;
  createdAt: string; // ISO timestamp
  profileId: ProfileId;
  strategy: GenerationStrategy;
  coverageMode?: CoverageMode;
  includeSuperStar: boolean;
  lines: Array<{
    numbers: number[];
    superStar: number | null;
  }>;
  note?: string;
}

export type WinCategory =
  | "0"
  | "1"
  | "2"
  | "3"
  | "4"
  | "5"
  | "5+1"
  | "6"
  | "0+SS"
  | "1+SS"
  | "2+SS"
  | "3+SS"
  | "4+SS"
  | "5+SS"
  | "5+1+SS"
  | "6+SS";

export interface LinePrizeMatch {
  lineIndex: number;
  drawDateIso: string;
  drawDateDisplay: string;
  matchedNumbers: number[];
  matchedJolly: boolean;
  matchedSuperStar: boolean;
  category: WinCategory;
  isPrizeWin: boolean;
}

/**
 * Extension hook reserved for future System Generators (ridotti, ortogonali, integrali).
 * Not exposed in UI in v1 as requested by user.
 */
export interface SystemGeneratorPlugin {
  id: string;
  label: string;
  description: string;
  generateSystem(params: {
    poolSize: number;
    rules: RulesConfig;
  }): Promise<number[][]>;
}
