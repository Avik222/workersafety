import { describe, expect, it, vi } from "vitest";

import {
  createInitialFallFlowState,
  fallFlowReducer,
} from "./fallFlow";
import { vibrateWorker } from "./feedback";
import {
  createInitialSosFlowState,
  sosFlowReducer,
} from "./sosFlow";

describe("fallFlowReducer (W3 / W4)", () => {
  it("counts down to timeout and confirms fall", () => {
    let state = createInitialFallFlowState();
    state = fallFlowReducer(state, { type: "suspected", countdownS: 2 });
    expect(state.phase).toBe("countdown");
    state = fallFlowReducer(state, { type: "tick" });
    expect(state.secondsLeft).toBe(1);
    state = fallFlowReducer(state, { type: "tick" });
    expect(state.phase).toBe("notified");
    expect(state.confirmedBy).toBe("timeout");
    state = fallFlowReducer(state, { type: "help_acknowledged", ts: "2026-12-13T00:00:00Z" });
    expect(state.phase).toBe("acknowledged");
  });

  it("cancels on I'm OK and confirms immediately on worker help", () => {
    let s1 = fallFlowReducer(createInitialFallFlowState(), {
      type: "suspected",
      countdownS: 10,
    });
    s1 = fallFlowReducer(s1, { type: "cancel" });
    expect(s1.phase).toBe("idle");

    let s2 = fallFlowReducer(createInitialFallFlowState(), {
      type: "suspected",
      countdownS: 10,
    });
    s2 = fallFlowReducer(s2, { type: "confirm_worker" });
    expect(s2.phase).toBe("notified");
    expect(s2.confirmedBy).toBe("worker");
  });
});

describe("sosFlowReducer (W5) & feedback", () => {
  it("handles hold, early release, cancel window, and acknowledgement", () => {
    let s = createInitialSosFlowState();
    s = sosFlowReducer(s, { type: "hold_start" });
    s = sosFlowReducer(s, { type: "hold_cancel" });
    expect(s.phase).toBe("idle");

    s = sosFlowReducer(s, { type: "hold_start" });
    s = sosFlowReducer(s, { type: "hold_complete", cancelWindowS: 2 });
    expect(s.phase).toBe("sent_cancellable");
    s = sosFlowReducer(s, { type: "cancel_tick" });
    s = sosFlowReducer(s, { type: "cancel_tick" });
    expect(s.phase).toBe("waiting");
    s = sosFlowReducer(s, { type: "help_acknowledged", ts: "2026-12-13T00:00:00Z" });
    expect(s.phase).toBe("acknowledged");
  });

  it("feature-detects navigator.vibrate", () => {
    const vib = vi.fn().mockReturnValue(true);
    vi.stubGlobal("navigator", { vibrate: vib });
    expect(vibrateWorker([200, 100])).toBe(true);
    expect(vib).toHaveBeenCalledWith([200, 100]);
    vi.unstubAllGlobals();
  });
});
