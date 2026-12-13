import { describe, expect, it, vi } from "vitest";

import { classifyMotionState, FallDetector, type FallConfig } from "./fallDetector";
import { getMotionSensorStatus, requestMotionPermission } from "./sensors";
import { generateMotionTrace, type MotionTraceName } from "./traces";

const DEFAULT_FALL_CFG: FallConfig = {
  free_fall_g: 0.4,
  impact_g: 2.5,
  free_fall_min_ms: 80,
  impact_window_ms: 500,
  stillness_ms: 1500,
  stillness_max_g_dev: 0.15,
  confirm_countdown_s: 10,
};

function runTrace(name: MotionTraceName, stepMs = 40): number {
  const detector = new FallDetector(DEFAULT_FALL_CFG);
  const trace = generateMotionTrace(name, stepMs);
  let hits = 0;
  for (const sample of trace) {
    if (detector.push(sample).suspected) {
      hits += 1;
    }
  }
  return hits;
}

describe("fallDetector & traces", () => {
  it("produces no false positives on normal activities and stumble", () => {
    const nonFall: MotionTraceName[] = [
      "still",
      "walking",
      "running",
      "sitting",
      "jumping",
      "stumble",
    ];
    for (const name of nonFall) {
      expect(runTrace(name)).toBe(0);
    }
  });

  it("detects fall-like trace and phone drop at multiple sample rates", () => {
    expect(runTrace("fall", 40)).toBe(1);
    expect(runTrace("fall", 20)).toBe(1);
    expect(runTrace("phone_drop", 40)).toBe(1);
  });

  it("classifies still vs walking motion state", () => {
    expect(classifyMotionState(generateMotionTrace("still"))).toBe("still");
    expect(classifyMotionState(generateMotionTrace("walking"))).toBe("walking");
    expect(classifyMotionState([])).toBe("unknown");
  });
});

describe("motion sensors status", () => {
  it("detects insecure origin and iOS permission flow", async () => {
    vi.stubGlobal("isSecureContext", false);
    expect(getMotionSensorStatus()).toBe("insecure_origin");

    vi.stubGlobal("isSecureContext", true);
    const reqPerm = vi.fn().mockResolvedValue("granted");
    vi.stubGlobal("DeviceMotionEvent", { requestPermission: reqPerm });
    expect(getMotionSensorStatus()).toBe("needs_permission");
    expect(await requestMotionPermission()).toBe("active");
    vi.unstubAllGlobals();
  });
});
