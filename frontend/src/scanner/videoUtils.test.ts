import { describe, expect, it } from "vitest";

import { buildVideoFormData } from "../api/client";
import type { RiskLevel, VideoEvent, VideoFrameResult } from "../api/types";
import {
  buildVideoFrameOverlayInstructions,
  findNearestSampledFrame,
  formatVideoTime,
  mapEventsToTimelineSegments,
  validateVideoDuration,
  validateVideoFile,
} from "./videoUtils";

const LEVEL_COLORS: Record<RiskLevel, string> = {
  LOW: "#22c55e",
  MODERATE: "#f59e0b",
  HIGH: "#f97316",
  CRITICAL: "#ef4444",
};

describe("videoUtils", () => {
  it("finds nearest sampled frame at or before t", () => {
    const frames: VideoFrameResult[] = [
      { t: 0.5, persons: [], ppe_boxes: [] },
      { t: 1.0, persons: [], ppe_boxes: [] },
      { t: 1.5, persons: [], ppe_boxes: [] },
    ];
    expect(findNearestSampledFrame([], 0.5)).toBeNull();
    expect(findNearestSampledFrame(frames, 0.1)?.t).toBe(0.5);
    expect(findNearestSampledFrame(frames, 1.0)?.t).toBe(1.0);
    expect(findNearestSampledFrame(frames, 1.3)?.t).toBe(1.0);
    expect(findNearestSampledFrame(frames, 5.0)?.t).toBe(1.5);
  });

  it("formats video timestamps", () => {
    expect(formatVideoTime(0)).toBe("0:00.0");
    expect(formatVideoTime(4.5)).toBe("0:04.5");
    expect(formatVideoTime(65.2)).toBe("1:05.2");
  });

  it("validates video file type, size, and duration", () => {
    const limits = { allowed_types: ["video/mp4"], max_upload_mb: 10 };
    expect(validateVideoFile({ type: "video/mp4", size: 1024 }, limits)).toBeNull();
    expect(validateVideoFile({ type: "image/png", size: 1024 }, limits)).toContain(
      "Unsupported video type"
    );
    expect(
      validateVideoFile({ type: "video/mp4", size: 11 * 1024 * 1024 }, limits)
    ).toContain("exceeds maximum upload size");

    expect(validateVideoDuration(12, 30)).toBeNull();
    expect(validateVideoDuration(35, 30)).toContain("exceeds limit of 30s");
  });

  it("maps events to timeline segments per track", () => {
    const events: VideoEvent[] = [
      {
        type: "no_helmet",
        track_id: 2,
        start_t: 2.0,
        end_t: 4.0,
        confidence: 0.9,
      },
      {
        type: "in_danger_zone",
        track_id: 1,
        start_t: 0.0,
        end_t: 2.0,
        zone_id: "z1",
        confidence: 0.85,
      },
    ];
    const rows = mapEventsToTimelineSegments(events, 10);
    expect(rows.map((r) => r.trackId)).toEqual([1, 2]);
    expect(rows[0].segments[0].leftPct).toBeCloseTo(0);
    expect(rows[0].segments[0].widthPct).toBeCloseTo(20);
    expect(rows[1].segments[0].leftPct).toBeCloseTo(20);
  });

  it("builds overlay instructions with dashed outlines for derived evidence", () => {
    const frame: VideoFrameResult = {
      t: 1.0,
      persons: [
        {
          track_id: 3,
          bbox: [0.1, 0.2, 0.3, 0.8],
          helmet: "worn",
          vest: "worn",
          helmet_evidence: "detected",
          vest_evidence: "color_heuristic",
          zone_ids: ["z1"],
          risk: { score: 40, level: "MODERATE" },
        },
      ],
      ppe_boxes: [
        { role: "helmet", bbox: [0.15, 0.2, 0.25, 0.3], confidence: 0.88 },
        { role: "no_vest", bbox: [0.15, 0.4, 0.25, 0.6], confidence: 0.77 },
      ],
    };

    const all = buildVideoFrameOverlayInstructions(
      frame,
      { persons: true, ppe: true, violations: true, zones: true },
      LEVEL_COLORS
    );
    expect(all).toHaveLength(3);
    expect(all[0].dashed).toBe(true);
    expect(all[0].inZone).toBe(true);
    expect(all[0].label).toBe("#3 40");

    const noViolations = buildVideoFrameOverlayInstructions(
      frame,
      { persons: true, ppe: true, violations: false, zones: true },
      LEVEL_COLORS
    );
    expect(noViolations).toHaveLength(2);
  });

  it("builds FormData with expected fields", () => {
    const file = new File(["abc"], "clip.mp4", { type: "video/mp4" });
    const form = buildVideoFormData(
      file,
      [{ id: "z1", name: "Zone 1", points: [[0, 0], [1, 0], [1, 1]] }],
      0.35,
      2.0,
      true
    );
    expect(form.get("video")).toBe(file);
    expect(form.get("conf")).toBe("0.35");
    expect(form.get("sample_fps")).toBe("2");
    expect(form.get("log_incidents")).toBe("true");
    expect(JSON.parse(String(form.get("zones")))).toHaveLength(1);
  });
});
