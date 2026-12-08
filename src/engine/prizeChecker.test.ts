import { describe, expect, it } from "vitest";
import { checkPlayBatchWinnings, evaluateLineAgainstDraw } from "./prizeChecker";
import type { DrawRecord, SavedPlayBatch } from "./types";

describe("prizeChecker", () => {
  const sampleDraw: DrawRecord = {
    dateIso: "2026-12-08",
    dateDisplay: "08/12/2026",
    concorso: "196",
    numbers: [5, 14, 27, 48, 63, 81],
    jolly: 33,
    superStar: 77,
  };

  it("detects 5+1 (Jolly) and SuperStar wins accurately", () => {
    const res5plus1 = evaluateLineAgainstDraw([5, 14, 27, 33, 48, 63], 77, sampleDraw, 0);
    expect(res5plus1.category).toBe("5+1+SS");
    expect(res5plus1.isPrizeWin).toBe(true);
    expect(res5plus1.matchedJolly).toBe(true);
    expect(res5plus1.matchedSuperStar).toBe(true);

    const res0plusSS = evaluateLineAgainstDraw([1, 2, 3, 4, 6, 7], 77, sampleDraw, 1);
    expect(res0plusSS.category).toBe("0+SS");
    expect(res0plusSS.isPrizeWin).toBe(true);

    const res1NoSS = evaluateLineAgainstDraw([5, 2, 3, 4, 6, 7], 10, sampleDraw, 2);
    expect(res1NoSS.category).toBe("1");
    expect(res1NoSS.isPrizeWin).toBe(false);
  });

  it("ignores draws earlier than batch creation date", () => {
    const batch: SavedPlayBatch = {
      id: "play-1",
      createdAt: "2026-12-07T18:00:00Z",
      profileId: "ultra_rigorous",
      strategy: "uniform",
      includeSuperStar: true,
      lines: [{ numbers: [5, 14, 19, 30, 50, 72], superStar: 12 }],
    };
    const oldDraw: DrawRecord = { ...sampleDraw, dateIso: "2026-12-05", dateDisplay: "05/12/2026" };
    const wins = checkPlayBatchWinnings(batch, [sampleDraw, oldDraw]);
    expect(wins).toHaveLength(1);
    expect(wins[0].category).toBe("2");
    expect(wins[0].drawDateIso).toBe("2026-12-08");
  });
});
