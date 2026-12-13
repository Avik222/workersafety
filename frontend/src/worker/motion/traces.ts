import type { MotionSample } from "./sensors";

export type MotionTraceName =
  | "still"
  | "walking"
  | "running"
  | "sitting"
  | "jumping"
  | "phone_drop"
  | "fall"
  | "stumble";

function makeSample(t: number, mag: number): MotionSample {
  return { t, ax: 0, ay: 0, az: mag, magnitude_g: mag };
}

export function generateMotionTrace(
  name: MotionTraceName,
  stepMs = 40
): MotionSample[] {
  const samples: MotionSample[] = [];
  const pushDuration = (durationMs: number, fn: (elapsedMs: number, idx: number) => number) => {
    const count = Math.max(1, Math.round(durationMs / stepMs));
    const startT = samples.length > 0 ? samples[samples.length - 1].t + stepMs : 0;
    for (let i = 0; i < count; i += 1) {
      const t = startT + i * stepMs;
      samples.push(makeSample(t, fn(i * stepMs, i)));
    }
  };

  if (name === "still") {
    pushDuration(2500, (_, i) => 1.0 + (i % 2 === 0 ? 0.01 : -0.01));
  } else if (name === "walking") {
    pushDuration(2500, (e) => 1.0 + 0.25 * Math.sin(e / 120));
  } else if (name === "running") {
    pushDuration(2500, (e) => 1.0 + 0.85 * Math.sin(e / 75));
  } else if (name === "sitting") {
    pushDuration(400, () => 1.0);
    pushDuration(200, () => 0.72);
    pushDuration(160, () => 1.45);
    pushDuration(2000, () => 1.0);
  } else if (name === "jumping") {
    pushDuration(300, () => 1.0);
    pushDuration(160, () => 2.1);
    pushDuration(200, () => 0.25);
    pushDuration(160, () => 2.8);
    pushDuration(2000, (e) => 1.0 + 0.35 * Math.sin(e / 80));
  } else if (name === "phone_drop" || name === "fall") {
    pushDuration(300, () => 1.0);
    pushDuration(240, () => 0.15);
    pushDuration(120, () => 3.2);
    pushDuration(2000, (_, i) => 1.0 + (i % 2 === 0 ? 0.02 : -0.02));
  } else if (name === "stumble") {
    pushDuration(300, () => 1.0);
    pushDuration(160, () => 0.2);
    pushDuration(120, () => 2.8);
    pushDuration(2000, (e) => 1.0 + 0.45 * Math.sin(e / 90));
  }

  return samples;
}
