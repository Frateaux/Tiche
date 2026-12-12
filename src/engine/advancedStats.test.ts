import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import {
  computeHeatmapTrend,
  computePairAnalytics,
  computePositionAndBonusStats,
  computeRecentTrend,
  computeSpyAnalytics,
  computeTensionAndTriples,
  sliceDrawsByPeriod,
} from "./advancedStats";
import type { ArchiveSnapshotFile, DrawRecord } from "./types";

function loadSnapshotDraws(): DrawRecord[] {
  const raw = readFileSync(resolve(process.cwd(), "public/data/historical_draws.json"), "utf-8");
  return (JSON.parse(raw) as ArchiveSnapshotFile).draws;
}

describe("advancedStats engine", () => {
  const draws = loadSnapshotDraws();

  it("computes all 4,005 pairs accurately with companions and Lift", () => {
    const pairs = computePairAnalytics(draws);
    expect(pairs.totalDraws).toBe(draws.length);
    expect(pairs.topFrequentPairs).toHaveLength(15);
    expect(pairs.leastFrequentPairs).toHaveLength(15);
    expect(pairs.topOverduePairs).toHaveLength(15);
    expect(pairs.topFrequentPairs[0].count).toBeGreaterThanOrEqual(24);
    expect(pairs.leastFrequentPairs[0].count).toBeLessThanOrEqual(2);

    const comp = pairs.getCompanionsForNumber(29);
    expect(comp.bestCompanions).toHaveLength(8);
    expect(comp.worstCompanions).toHaveLength(8);
    expect(comp.bestCompanions[0].lift).toBeGreaterThan(1);
    expect(comp.worstCompanions[0].count).toBeLessThanOrEqual(comp.bestCompanions[0].count);
  });

  it("computes Spy numbers strictly in chronological direction t -> t+1", () => {
    const synthetic: DrawRecord[] = [
      // t = 1 (newest): [10, 20, 30, 40, 50, 60]
      { dateIso: "2026-12-10", dateDisplay: "10/12/2026", concorso: null, numbers: [10, 20, 30, 40, 50, 60], jolly: null, superStar: null },
      // t = 0 (older): [1, 2, 3, 4, 5, 6]
      { dateIso: "2026-12-08", dateDisplay: "08/12/2026", concorso: null, numbers: [1, 2, 3, 4, 5, 6], jolly: null, superStar: null },
    ];
    const spy = computeSpyAnalytics(synthetic);
    expect(spy.totalTransitions).toBe(1);
    // After 1 (at t=0), 10 appeared at t=1 (100%)
    const after1 = spy.getSpiesForNumber(1);
    expect(after1.find((s) => s.number === 10)?.count).toBe(1);
    expect(after1.find((s) => s.number === 10)?.pct).toBe(100);
    // After 10 (at t=1), nothing occurred yet -> count 0
    const after10 = spy.getSpiesForNumber(10);
    expect(after10[0].count).toBe(0);
  });

  it("computes Tension Index (delay/maxDelay) and Top historical triples", () => {
    const res = computeTensionAndTriples(draws);
    expect(res.allNumbers).toHaveLength(90);
    expect(res.topTension).toHaveLength(12);
    for (const item of res.allNumbers) {
      expect(item.maxHistoricalDelay).toBeGreaterThanOrEqual(item.currentDelay);
      expect(item.tensionPct).toBeGreaterThanOrEqual(0);
      expect(item.tensionPct).toBeLessThanOrEqual(100);
    }
    expect(res.topTriples.length).toBeGreaterThan(0);
    expect(res.topTriples[0].count).toBeGreaterThanOrEqual(3);
  });

  it("computes 90-cell heatmap, 30-draw trend, and ordered positions N1..N6 + bonus stats", () => {
    const heat = computeHeatmapTrend(draws, 100);
    expect(heat.cells).toHaveLength(90);
    expect(heat.cells[0].number).toBe(1);
    expect(heat.cells[89].number).toBe(90);
    expect(heat.hottest).toHaveLength(8);
    expect(heat.coldest).toHaveLength(8);

    const trend = computeRecentTrend(draws, 30);
    expect(trend.points).toHaveLength(30);
    expect(trend.avgSum).toBeGreaterThan(150);
    expect(trend.avgSum).toBeLessThan(390);

    const pos = computePositionAndBonusStats(draws);
    expect(pos.positions).toHaveLength(6);
    for (let i = 0; i < 5; i += 1) {
      expect(pos.positions[i].avg).toBeLessThan(pos.positions[i + 1].avg);
    }
    expect(pos.jollyTopFrequent).toHaveLength(8);
    expect(pos.superStarTopOverdue).toHaveLength(8);

    expect(sliceDrawsByPeriod(draws, "100")).toHaveLength(100);
    expect(sliceDrawsByPeriod(draws, "1y").length).toBeGreaterThan(100);
    expect(sliceDrawsByPeriod(draws, "1y").length).toBeLessThan(300);
  });
});
