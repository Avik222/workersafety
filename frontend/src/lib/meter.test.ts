import { describe, expect, it } from "vitest";

import { computeMeterSegments, pushPeakHistory } from "./meter";

describe("segmented meter and peak history", () => {
  const levels = { moderate_min: 35, high_min: 60, critical_min: 80 };

  it("colours segments from green through amber and orange to red", () => {
    const segments = computeMeterSegments(65, levels, 20);
    expect(segments).toHaveLength(20);
    expect(segments[0].colorClass).toBe("bg-emerald-500");
    expect(segments[0].active).toBe(true);
    expect(segments[7].colorClass).toBe("bg-amber-400");
    expect(segments[12].colorClass).toBe("bg-orange-500");
    expect(segments[16].colorClass).toBe("bg-red-500");
    expect(segments[19].active).toBe(false);
  });

  it("caps peak history ring buffer at maxBars", () => {
    let hist: number[] = [];
    for (let i = 1; i <= 5; i++) {
      hist = pushPeakHistory(hist, i * 10, 3);
    }
    expect(hist).toEqual([30, 40, 50]);
  });
});
