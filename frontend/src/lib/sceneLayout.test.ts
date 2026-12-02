import { describe, expect, it } from "vitest";

import {
  chooseLabelDensity,
  clampAndDeoverlapTags,
  fitOrthographicZoom,
  siteExtentFromBounds,
} from "./sceneLayout";

describe("sceneLayout helpers", () => {
  it("computes fitted orthographic zoom across sizes, zero/tiny, and extreme aspect ratios", () => {
    const extent = siteExtentFromBounds({ x_min: -30, x_max: 30, z_min: -30, z_max: 30 });
    expect(extent).toBeGreaterThan(60);

    const desktop = fitOrthographicZoom(1100, 760, extent, 0.14);
    const mobile = fitOrthographicZoom(360, 380, extent, 0.14);
    expect(desktop.zoom).toBeGreaterThan(mobile.zoom);
    expect(desktop.minZoom).toBeLessThan(desktop.zoom);
    expect(desktop.maxZoom).toBeGreaterThan(desktop.zoom);

    const zero = fitOrthographicZoom(0, 0, extent);
    expect(zero).toEqual({ zoom: 10, minZoom: 5, maxZoom: 30 });

    const tiny = fitOrthographicZoom(10, 10, extent);
    expect(tiny).toEqual({ zoom: 10, minZoom: 5, maxZoom: 30 });

    const ultrawide = fitOrthographicZoom(2400, 400, extent, 0.14);
    const tall = fitOrthographicZoom(400, 1200, extent, 0.14);
    expect(ultrawide.zoom).toBeLessThan(desktop.zoom);
    expect(tall.zoom).toBeLessThan(desktop.zoom);
  });

  it("chooses label density automatically and respects overrides", () => {
    expect(chooseLabelDensity(900, "auto")).toBe("full");
    expect(chooseLabelDensity(540, "auto")).toBe("compact");
    expect(chooseLabelDensity(320, "auto")).toBe("minimal");
    expect(chooseLabelDensity(320, "full")).toBe("full");
    expect(chooseLabelDensity(900, "off")).toBe("off");
  });

  it("clamps tags inside canvas bounds and nudges colliding tags apart", () => {
    const tags = [
      { id: "a", x: 5, y: 5, width: 120, height: 24 },
      { id: "b", x: 10, y: 8, width: 120, height: 24 },
      { id: "c", x: 999, y: 999, width: 100, height: 24 },
    ];
    const laidOut = clampAndDeoverlapTags(tags, 500, 400, 12);
    expect(laidOut[0].x).toBeGreaterThanOrEqual(72);
    expect(laidOut[0].y).toBeGreaterThanOrEqual(24);
    expect(laidOut[2].x).toBeLessThanOrEqual(500 - 12 - 50);
    expect(laidOut[2].y).toBeLessThanOrEqual(400 - 12 - 12);
    expect(Math.abs(laidOut[0].y - laidOut[1].y)).toBeGreaterThan(10);
  });
});
