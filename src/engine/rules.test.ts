import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { buildHistoricalIndex } from "./historicalIndex";
import {
  createProfileConfig,
  estimateRemainingCombinations,
  inspectCandidate,
  normalizeRulesConfig,
  validateCandidate,
} from "./rules";
import type { ArchiveSnapshotFile } from "./types";

function loadSnapshotIndex() {
  const raw = readFileSync(resolve(process.cwd(), "public/data/historical_draws.json"), "utf-8");
  const parsed = JSON.parse(raw) as ArchiveSnapshotFile;
  return buildHistoricalIndex(parsed.draws);
}

describe("Tiche 30 Statistical Rules", () => {
  const index = loadSnapshotIndex();

  it("loads full historical archive including latest draws", () => {
    expect(index.totalDraws).toBeGreaterThanOrEqual(3294);
    expect(index.latestDraw?.numbers).toHaveLength(6);
    const dec5 = index.draws.find((d) => d.dateIso === "2026-12-05");
    expect(dec5?.numbers).toEqual([3, 4, 21, 26, 67, 79]);
  });

  it("rejects historical duplicates (R01), historical 5-matches (R02), and ombra +-1 including circular 1<->90 (R03)", () => {
    const cfg = createProfileConfig("standard");
    const histLine = index.draws[10].numbers;
    expect(inspectCandidate(histLine, index, cfg).find((r) => r.id === "R01")?.passed).toBe(false);

    // 5-number match with historical draw
    const fiveMatch = [...histLine.slice(0, 5), histLine[5] === 90 ? 1 : histLine[5] + 1].sort(
      (a, b) => a - b
    );
    expect(inspectCandidate(fiveMatch, index, cfg).find((r) => r.id === "R02")?.passed).toBe(false);

    // Ombra circular test: draw with 90 -> +1 wraps to 1
    const drawWith90 = index.draws.find((d) => d.numbers[5] === 90)!;
    const ombraCirc = drawWith90.numbers.map((n) => (n === 90 ? 1 : n + 1)).sort((a, b) => a - b);
    expect(inspectCandidate(ombraCirc, index, cfg).find((r) => r.id === "R03")?.passed).toBe(false);
  });

  it("enforces geometric, parity, distribution, and lottological rules R04..R30", () => {
    const ultra = createProfileConfig("ultra_rigorous");
    const hyper = createProfileConfig("hyper_selective");

    // 3 consecutive numbers (R06)
    expect(inspectCandidate([4, 5, 6, 35, 62, 81], index, ultra).find((r) => r.id === "R06")?.passed).toBe(false);
    // 2 consecutive pairs allowed in standard/R07 but blocked by R27 in ultra
    expect(inspectCandidate([4, 5, 33, 50, 80, 81], index, ultra).find((r) => r.id === "R27")?.passed).toBe(false);
    // All even (R11)
    expect(inspectCandidate([2, 18, 34, 52, 70, 88], index, ultra).find((r) => r.id === "R11")?.passed).toBe(false);
    // Same cadenza >= 4 (R15)
    expect(inspectCandidate([1, 11, 21, 31, 55, 78], index, ultra).find((r) => r.id === "R15")?.passed).toBe(false);
    // > 2 gemelli (R16)
    expect(inspectCandidate([11, 22, 33, 47, 65, 81], index, ultra).find((r) => r.id === "R16")?.passed).toBe(false);
    // Arithmetic progression of 4 (R17)
    expect(inspectCandidate([10, 22, 34, 46, 63, 85], index, ultra).find((r) => r.id === "R17")?.passed).toBe(false);
    // > 4 birthday numbers <= 31 (R18)
    expect(inspectCandidate([2, 9, 15, 24, 31, 72], index, ultra).find((r) => r.id === "R18")?.passed).toBe(false);
    // 2 symmetric pairs summing to 91 (R20): (10,81) and (20,71)
    expect(inspectCandidate([10, 20, 35, 52, 71, 81], index, ultra).find((r) => r.id === "R20")?.passed).toBe(false);
    // 2 vertibili pairs (R21): (12,21) and (37,73)
    expect(inspectCandidate([12, 21, 37, 50, 73, 88], index, ultra).find((r) => r.id === "R21")?.passed).toBe(false);
    // Missing a trentina (R25): none in 31..60
    expect(inspectCandidate([5, 14, 27, 64, 75, 88], index, ultra).find((r) => r.id === "R25")?.passed).toBe(false);
    // Hyper-selective requires 0 consecutive pairs
    expect(inspectCandidate([7, 8, 25, 42, 69, 83], index, hyper).find((r) => r.id === "R27")?.passed).toBe(false);

    // Valid strong balanced candidate in standard
    const std = createProfileConfig("standard");
    expect(validateCandidate([7, 19, 34, 48, 65, 82], index, std).failedRule).not.toBe("R06");
  });

  it("estimates monotonically shrinking remaining combinations across the 4 profiles", () => {
    const estStd = estimateRemainingCombinations(index, createProfileConfig("standard"), 6000);
    const estRig = estimateRemainingCombinations(index, createProfileConfig("rigorous"), 6000);
    const estUlt = estimateRemainingCombinations(index, createProfileConfig("ultra_rigorous"), 6000);
    const estHyp = estimateRemainingCombinations(index, createProfileConfig("hyper_selective"), 6000);

    expect(estStd.remainingPct).toBeGreaterThan(75);
    expect(estRig.remainingPct).toBeLessThan(estStd.remainingPct);
    expect(estUlt.remainingPct).toBeLessThan(estRig.remainingPct);
    expect(estHyp.remainingPct).toBeLessThan(estUlt.remainingPct);
    expect(estHyp.remainingPct).toBeGreaterThan(2);
    expect(estHyp.remainingPct).toBeLessThan(12);
  });

  it("enforces R32 positional corridors and R31 pair affinity lift, plus legacy config migration", () => {
    const ultra = createProfileConfig("ultra_rigorous");

    // 4 numbers squeezed into middle positions violating N1..N6 p5-95 corridors
    expect(inspectCandidate([38, 39, 41, 43, 45, 55], index, ultra).find((r) => r.id === "R32")?.passed).toBe(false);

    // Synthesize an artificially cold pair-lift candidate check
    const coldCheckConfig = { ...ultra, minAvgPairLift: 1.8 };
    expect(inspectCandidate([7, 19, 34, 48, 65, 82], index, coldCheckConfig).find((r) => r.id === "R31")?.passed).toBe(false);

    // Legacy 30-rule config migration preserves existing toggles and fills R31/R32 defaults
    const legacyCfg = {
      profileId: "ultra_rigorous" as const,
      enabled: { R01: false } as unknown as ReturnType<typeof createProfileConfig>["enabled"],
    };
    const migrated = normalizeRulesConfig(legacyCfg);
    expect(migrated.enabled.R01).toBe(false);
    expect(migrated.enabled.R31).toBe(true);
    expect(migrated.enabled.R32).toBe(true);
    expect(migrated.minAvgPairLift).toBe(0.9);
  });
});
