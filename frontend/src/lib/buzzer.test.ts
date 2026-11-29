import { describe, expect, it, vi } from "vitest";

import { createBuzzer } from "./buzzer";

function makeMockAudioContext() {
  const osc = {
    type: "sine",
    frequency: { setValueAtTime: vi.fn() },
    connect: vi.fn(),
    start: vi.fn(),
    stop: vi.fn(),
  };
  const gain = {
    gain: { setValueAtTime: vi.fn(), exponentialRampToValueAtTime: vi.fn() },
    connect: vi.fn(),
  };
  const ctx = {
    state: "running",
    currentTime: 0,
    destination: {},
    resume: vi.fn().mockResolvedValue(undefined),
    createOscillator: vi.fn(() => osc),
    createGain: vi.fn(() => gain),
  };
  return { ctx, osc, gain };
}

describe("buzzer", () => {
  it("does not play before first user gesture, and plays distinct patterns when armed", () => {
    const { ctx, osc } = makeMockAudioContext();
    const vibrate = vi.fn();
    const storageMap = new Map<string, string>();
    const storage = {
      getItem: (k: string) => storageMap.get(k) ?? null,
      setItem: (k: string, v: string) => {
        storageMap.set(k, v);
      },
    };

    const buzzer = createBuzzer({
      createAudioContext: () => ctx as unknown as AudioContext,
      vibrate,
      storage,
    });

    expect(buzzer.playAlert("HIGH", ["HIGH", "CRITICAL"])).toBe(false);
    expect(ctx.createOscillator).not.toHaveBeenCalled();

    buzzer.arm();
    expect(buzzer.playAlert("LOW", ["HIGH", "CRITICAL"])).toBe(false);

    expect(buzzer.playAlert("HIGH", ["HIGH", "CRITICAL"])).toBe(true);
    expect(ctx.createOscillator).toHaveBeenCalledTimes(1);
    expect(vibrate).toHaveBeenCalledWith([150]);

    ctx.createOscillator.mockClear();
    osc.frequency.setValueAtTime.mockClear();

    expect(buzzer.playAlert("CRITICAL", ["HIGH", "CRITICAL"])).toBe(true);
    expect(ctx.createOscillator).toHaveBeenCalledTimes(3);
    expect(vibrate).toHaveBeenLastCalledWith([140, 80, 140, 80, 220]);

    buzzer.setMuted(true);
    expect(buzzer.isMuted()).toBe(true);
    expect(storageMap.get("wsrms_buzzer_muted")).toBe("true");
    expect(buzzer.playAlert("CRITICAL", ["HIGH", "CRITICAL"])).toBe(false);
  });
});
