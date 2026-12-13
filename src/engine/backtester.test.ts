import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { runWalkForwardBacktest } from "./backtester";
import { createProfileConfig } from "./rules";
import type { ArchiveSnapshotFile } from "./types";

function loadDraws() {
  const raw = readFileSync(resolve(process.cwd(), "public/data/historical_draws.json"), "utf-8");
  const parsed = JSON.parse(raw) as ArchiveSnapshotFile;
  return parsed.draws;
}

describe("Walk-Forward Historical Backtester", () => {
  const draws = loadDraws();

  it("runs deterministically over 30 draws with 4 disjoint Tiche Smart lines", () => {
    const rules = createProfileConfig("ultra_rigorous");
    const resA = runWalkForwardBacktest(draws, {
      windowDraws: 30,
      linesPerDraw: 4,
      rules,
      strategy: "smart",
      coverageMode: "disjoint",
      seed: 123456,
    });
    const resB = runWalkForwardBacktest(draws, {
      windowDraws: 30,
      linesPerDraw: 4,
      rules,
      strategy: "smart",
      coverageMode: "disjoint",
      seed: 123456,
    });

    expect(resA.windowDraws).toBe(30);
    expect(resA.linesPerDraw).toBe(4);
    expect(resA.tiche.totalLinesPlayed).toBe(120);
    expect(resA.baseline.totalLinesPlayed).toBe(120);
    expect(resA.tiche.avgUniqueNumbersPerDraw).toBe(24);
    expect(resA.tiche).toEqual(resB.tiche);
    expect(resA.baseline).toEqual(resB.baseline);
    expect(resA.durationMs).toBeLessThan(3000);
  });
});
