import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { generateSestine } from "./generator";
import { buildHistoricalIndex } from "./historicalIndex";
import { countOverlapSorted, createProfileConfig, validateCandidate } from "./rules";
import type { ArchiveSnapshotFile } from "./types";

function loadIndex() {
  const raw = readFileSync(resolve(process.cwd(), "public/data/historical_draws.json"), "utf-8");
  const parsed = JSON.parse(raw) as ArchiveSnapshotFile;
  return buildHistoricalIndex(parsed.draws);
}

describe("Tiche Sestine Generator", () => {
  const index = loadIndex();

  it("generates 10 valid diversified lines under ultra_rigorous default profile", () => {
    const rules = createProfileConfig("ultra_rigorous");
    const res = generateSestine(index, {
      count: 10,
      strategy: "uniform",
      includeSuperStar: true,
      rules,
    });

    expect(res.lines).toHaveLength(10);
    expect(res.relaxedBatchOverlap).toBe(false);
    expect(res.durationMs).toBeLessThan(1000);

    const seenLines: number[][] = [];
    for (const line of res.lines) {
      expect(line.numbers).toHaveLength(6);
      expect(line.superStar).toBeGreaterThanOrEqual(1);
      expect(line.superStar).toBeLessThanOrEqual(90);
      const check = validateCandidate(line.numbers, index, rules, seenLines);
      expect(check.valid).toBe(true);
      for (const prev of seenLines) {
        expect(countOverlapSorted(line.numbers, prev)).toBeLessThanOrEqual(2);
      }
      seenLines.push(line.numbers);
    }
  });

  it("generates 50 valid lines under hyper_selective Nucleo Puro with mixed strategy", () => {
    const rules = createProfileConfig("hyper_selective");
    const res = generateSestine(index, {
      count: 50,
      strategy: "mixed",
      includeSuperStar: false,
      rules,
    });

    expect(res.lines).toHaveLength(50);
    for (const line of res.lines) {
      expect(line.superStar).toBeNull();
      const check = validateCandidate(line.numbers, index, rules);
      expect(check.valid).toBe(true);
    }
  });

  it("supports zero-overlap disjoint coverage (10 and 15 lines) and Tiche Smart strategy", () => {
    const rules = createProfileConfig("ultra_rigorous");
    const res10 = generateSestine(index, {
      count: 10,
      strategy: "smart",
      coverageMode: "disjoint",
      includeSuperStar: false,
      rules,
    });

    expect(res10.lines).toHaveLength(10);
    expect(res10.coverageMode).toBe("disjoint");
    expect(res10.uniqueNumbersCovered).toBe(60);
    expect(res10.maxIntraBatchOverlap).toBe(0);
    for (const line of res10.lines) {
      expect(line.metrics.avgPairLift).toBeGreaterThan(0.8);
      expect(validateCandidate(line.numbers, index, rules).valid).toBe(true);
    }

    const res15 = generateSestine(index, {
      count: 15,
      strategy: "smart",
      coverageMode: "disjoint",
      includeSuperStar: false,
      rules,
    });
    expect(res15.lines).toHaveLength(15);
    expect(res15.uniqueNumbersCovered).toBeGreaterThanOrEqual(84);
    expect(res15.durationMs).toBeLessThan(2000);
  });
});
