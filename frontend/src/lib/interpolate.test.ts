import { describe, expect, it } from "vitest";

import { clampToSiteBounds, dampPosition } from "./interpolate";

describe("interpolation and bounds clamping", () => {
  it("damps position towards target without overshooting", () => {
    const next = dampPosition({ x: 0, z: 0 }, { x: 10, z: -10 }, 8, 0.1);
    expect(next.x).toBeGreaterThan(0);
    expect(next.x).toBeLessThan(10);
    expect(next.z).toBeLessThan(0);
    expect(next.z).toBeGreaterThan(-10);
  });

  it("clamps pointer ground hits to config bounds", () => {
    const bounds = { x_min: -30, x_max: 30, z_min: -30, z_max: 30 };
    expect(clampToSiteBounds(45, -12, bounds)).toEqual({ x: 30, z: -12 });
    expect(clampToSiteBounds(-50, 99, bounds)).toEqual({ x: -30, z: 30 });
    expect(clampToSiteBounds(5, -5, bounds)).toEqual({ x: 5, z: -5 });
  });
});
