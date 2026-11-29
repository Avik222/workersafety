import { describe, expect, it } from "vitest";

import {
  bboxToCanvas,
  computeContainedRect,
  pointInPolygon,
  polygonCentroid,
  toCanvas,
  toNormalized,
  validatePolygon,
} from "./geometry";

describe("scanner geometry", () => {
  it("computes contained image rect and round-trips normalized/canvas coordinates", () => {
    const rect = computeContainedRect(800, 600, 1600, 900);
    expect(rect.x).toBe(0);
    expect(rect.width).toBe(800);
    expect(rect.height).toBe(450);
    expect(rect.y).toBe(75);

    const norm = toNormalized(400, 300, rect);
    expect(norm[0]).toBeCloseTo(0.5, 5);
    expect(norm[1]).toBeCloseTo(0.5, 5);

    const canvas = toCanvas(norm[0], norm[1], rect);
    expect(canvas[0]).toBeCloseTo(400, 5);
    expect(canvas[1]).toBeCloseTo(300, 5);

    const box = bboxToCanvas([0.25, 0.2, 0.75, 0.8], rect);
    expect(box.x).toBeCloseTo(200, 5);
    expect(box.y).toBeCloseTo(165, 5);
    expect(box.width).toBeCloseTo(400, 5);
    expect(box.height).toBeCloseTo(270, 5);
  });

  it("validates polygons, computes centroids, and tests point-in-polygon", () => {
    expect(validatePolygon([[0.1, 0.1], [0.2, 0.2]]).valid).toBe(false);
    expect(
      validatePolygon([
        [0.1, 0.1],
        [0.1, 0.1],
        [0.3, 0.3],
      ]).valid
    ).toBe(false);

    const square: Array<[number, number]> = [
      [0.2, 0.2],
      [0.6, 0.2],
      [0.6, 0.6],
      [0.2, 0.6],
    ];
    expect(validatePolygon(square).valid).toBe(true);
    const centroid = polygonCentroid(square);
    expect(centroid[0]).toBeCloseTo(0.4, 5);
    expect(centroid[1]).toBeCloseTo(0.4, 5);
    expect(pointInPolygon(0.4, 0.4, square)).toBe(true);
    expect(pointInPolygon(0.1, 0.1, square)).toBe(false);
  });
});
