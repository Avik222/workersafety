import { describe, expect, it } from "vitest";

import { ApiError, buildScanFormData } from "../api/client";
import type { ScanResult } from "../api/types";
import { buildOverlayInstructions, formatScanError } from "./overlays";

describe("scanner FormData, overlays, and error formatting", () => {
  it("builds multipart FormData with serialized zones and flags", () => {
    const file = new File(["abc"], "site.png", { type: "image/png" });
    const zones = [
      {
        id: "z1",
        name: "Zone 1",
        points: [
          [0.1, 0.1],
          [0.4, 0.1],
          [0.4, 0.4],
        ] as Array<[number, number]>,
      },
    ];
    const form = buildScanFormData(file, zones, 0.45, true);
    expect(form.get("image")).toBe(file);
    expect(JSON.parse(String(form.get("zones")))).toEqual(zones);
    expect(form.get("conf")).toBe("0.45");
    expect(form.get("log_incidents")).toBe("true");
  });

  it("maps ScanResult into person and PPE overlay box instructions", () => {
    const result: ScanResult = {
      image: { width: 1000, height: 500 },
      model: { repo_id: "test/model", is_fallback: false, ppe_capable: true },
      conf: 0.35,
      inference_ms: 120,
      detections: [
        {
          id: 0,
          role: "person",
          label: "person",
          confidence: 0.92,
          bbox: [0.1, 0.1, 0.3, 0.9],
          person_id: 0,
        },
        {
          id: 1,
          role: "helmet",
          label: "hardhat",
          confidence: 0.88,
          bbox: [0.15, 0.12, 0.25, 0.22],
          person_id: 0,
        },
        {
          id: 2,
          role: "no_vest",
          label: "no-safety vest",
          confidence: 0.75,
          bbox: [0.14, 0.35, 0.26, 0.55],
          person_id: 0,
        },
      ],
      persons: [
        {
          id: 0,
          bbox: [0.1, 0.1, 0.3, 0.9],
          confidence: 0.92,
          helmet: "worn",
          vest: "missing",
          zone_ids: ["z1"],
          risk: { score: 65, level: "HIGH" },
        },
      ],
      zones: [{ id: "z1", name: "Zone 1", person_ids: [0], risk: { score: 65, level: "HIGH" } }],
      violations: [
        { person_id: 0, type: "no_vest", confidence: 0.75 },
        { person_id: 0, type: "in_danger_zone", zone_id: "z1", confidence: 0.92 },
      ],
      scene: { score: 65, level: "HIGH", person_count: 1, violation_count: 2 },
      logged_incidents: 0,
    };

    const boxes = buildOverlayInstructions(
      result,
      { x: 0, y: 0, width: 1000, height: 500 },
      { persons: true, ppe: true, violations: true, zones: true },
      0
    );
    expect(boxes).toHaveLength(3);
    expect(boxes[0].kind).toBe("person");
    expect(boxes[0].highlighted).toBe(true);
    expect(boxes[0].halo).toBe(true);
    expect(boxes[1].color).toBe("#22c55e");
    expect(boxes[2].color).toBe("#ef4444");
  });

  it("formats 415, 413, 422, and 503 ApiError responses clearly", () => {
    expect(
      formatScanError(new ApiError(415, { code: "unsupported_media", message: "Bad image", details: {} }))
    ).toContain("415");
    expect(
      formatScanError(new ApiError(413, { code: "payload_too_large", message: "Too big", details: {} }))
    ).toContain("413");
    expect(
      formatScanError(new ApiError(422, { code: "validation_error", message: "Bad zones", details: {} }))
    ).toContain("422");
    expect(
      formatScanError(new ApiError(503, { code: "model_unavailable", message: "Run warmup", details: {} }))
    ).toContain("503");
  });
});
