import { describe, expect, it } from "vitest";
import { parseNumbersQuery, searchDrawsByNumbers } from "./archiveSearch";
import type { DrawRecord } from "./types";

const SAMPLE_DRAWS: DrawRecord[] = [
  {
    dateIso: "2026-12-12",
    dateDisplay: "12/12/2026",
    concorso: "198",
    numbers: [13, 32, 42, 50, 55, 79],
    jolly: 52,
    superStar: 85,
  },
  {
    dateIso: "2026-12-11",
    dateDisplay: "11/12/2026",
    concorso: "197",
    numbers: [3, 28, 37, 39, 67, 90],
    jolly: 84,
    superStar: 72,
  },
  {
    dateIso: "2025-06-12",
    dateDisplay: "12/06/2025",
    concorso: "92",
    numbers: [3, 12, 28, 37, 45, 72],
    jolly: 19,
    superStar: 30,
  },
];

describe("archiveSearch", () => {
  it("parses single or multiple numbers cleanly and rejects invalid tokens", () => {
    const p1 = parseNumbersQuery("3, 28 - 37; 99 abc 28");
    expect(p1.numbers).toEqual([3, 28, 37]);
    expect(p1.invalidTokens).toEqual(["99", "abc"]);
    expect(p1.truncated).toBe(false);

    const p2 = parseNumbersQuery("1 2 3 4 5 6 7");
    expect(p2.numbers).toEqual([1, 2, 3, 4, 5, 6]);
    expect(p2.truncated).toBe(true);
  });

  it("does NOT match numbers inside dates (e.g. searching 12 ignores 12/12/2026 without ball 12)", () => {
    const res = searchDrawsByNumbers(SAMPLE_DRAWS, {
      numbers: [12],
      matchMode: "all",
      minMatches: 1,
      includeJollyAndSuperStar: false,
      yearFilter: "all",
    });

    expect(res.totalFound).toBe(1);
    expect(res.matches[0].draw.dateIso).toBe("2025-06-12");
  });

  it("supports combination search in 'all' and 'atLeast' modes plus year filter", () => {
    // 3, 28, 37 appear in both 2026-12-11 and 2025-06-12
    const allRes = searchDrawsByNumbers(SAMPLE_DRAWS, {
      numbers: [3, 28, 37],
      matchMode: "all",
      minMatches: 3,
      includeJollyAndSuperStar: false,
      yearFilter: "all",
    });
    expect(allRes.totalFound).toBe(2);

    // Filter to 2026 only
    const year2026 = searchDrawsByNumbers(SAMPLE_DRAWS, {
      numbers: [3, 28, 37],
      matchMode: "all",
      minMatches: 3,
      includeJollyAndSuperStar: false,
      yearFilter: "2026",
    });
    expect(year2026.totalFound).toBe(1);
    expect(year2026.matches[0].draw.dateIso).toBe("2026-12-11");

    // At least 2 out of [3, 28, 37, 90]: 2026-12-11 has 4/4, 2025-06-12 has 3/4
    const atLeast2 = searchDrawsByNumbers(SAMPLE_DRAWS, {
      numbers: [3, 28, 37, 90],
      matchMode: "atLeast",
      minMatches: 2,
      includeJollyAndSuperStar: false,
      yearFilter: "all",
    });
    expect(atLeast2.totalFound).toBe(2);
    expect(atLeast2.bestMatchCount).toBe(4);
    expect(atLeast2.matches[0].draw.dateIso).toBe("2026-12-11");
    expect(atLeast2.matches[0].totalMatched).toBe(4);
    expect(atLeast2.matches[1].totalMatched).toBe(3);
  });

  it("controls Jolly and SuperStar inclusion strictly", () => {
    const withoutBonus = searchDrawsByNumbers(SAMPLE_DRAWS, {
      numbers: [52, 85],
      matchMode: "all",
      minMatches: 2,
      includeJollyAndSuperStar: false,
      yearFilter: "all",
    });
    expect(withoutBonus.totalFound).toBe(0);

    const withBonus = searchDrawsByNumbers(SAMPLE_DRAWS, {
      numbers: [52, 85],
      matchMode: "all",
      minMatches: 2,
      includeJollyAndSuperStar: true,
      yearFilter: "all",
    });
    expect(withBonus.totalFound).toBe(1);
    expect(withBonus.matches[0].draw.dateIso).toBe("2026-12-12");
    expect(withBonus.matches[0].matchedJolly).toBe(true);
    expect(withBonus.matches[0].matchedSuperStar).toBe(true);
  });
});
