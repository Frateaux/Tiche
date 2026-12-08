import { describe, expect, it } from "vitest";
import { GEMINI_DEFAULT_MODEL, validateGeminiDraws } from "./geminiSyncService";

describe("geminiSyncService", () => {
  it("uses gemini-3.5-flash-lite as the default model", () => {
    expect(GEMINI_DEFAULT_MODEL).toBe("gemini-3.5-flash-lite");
  });

  it("validates and filters Gemini draw payloads strictly", () => {
    const payload = {
      draws: [
        {
          dateIso: "2026-12-06",
          concorso: "195",
          numbers: [45, 3, 12, 88, 21, 67],
          jolly: 19,
          superStar: 5,
          sourceUrl: "https://www.superenalotto.it/",
        },
        {
          // Invalid: older than latestDateIso
          dateIso: "2026-12-05",
          numbers: [1, 2, 3, 4, 5, 6],
        },
        {
          // Invalid: duplicate ball
          dateIso: "2026-12-07",
          numbers: [1, 1, 3, 4, 5, 6],
        },
        {
          // Invalid: future date
          dateIso: "2099-01-01",
          numbers: [1, 2, 3, 4, 5, 6],
        },
      ],
    };

    const valid = validateGeminiDraws(payload, "2026-12-05", "2026-12-08");
    expect(valid).toHaveLength(1);
    expect(valid[0].dateIso).toBe("2026-12-06");
    expect(valid[0].dateDisplay).toBe("06/12/2026");
    expect(valid[0].numbers).toEqual([3, 12, 21, 45, 67, 88]);
    expect(valid[0].jolly).toBe(19);
    expect(valid[0].superStar).toBe(5);
  });
});
