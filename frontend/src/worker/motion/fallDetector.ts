import type { MotionSample } from "./sensors";

export interface FallConfig {
  free_fall_g: number;
  impact_g: number;
  free_fall_min_ms: number;
  impact_window_ms: number;
  stillness_ms: number;
  stillness_max_g_dev: number;
  confirm_countdown_s: number;
}

export type FallDetectorPhase =
  | "idle"
  | "free_fall"
  | "impact"
  | "stillness";

export interface FallDetectionEvent {
  suspected: boolean;
  reason: string;
  phase: FallDetectorPhase;
}

export function classifyMotionState(
  samples: MotionSample[]
): "still" | "walking" | "unknown" {
  if (samples.length < 4) {
    return "unknown";
  }
  const mags = samples.map((s) => s.magnitude_g);
  const mean = mags.reduce((a, b) => a + b, 0) / mags.length;
  const variance =
    mags.reduce((acc, v) => acc + (v - mean) ** 2, 0) / mags.length;
  const stdDev = Math.sqrt(variance);
  if (stdDev < 0.08) {
    return "still";
  }
  return "walking";
}

export class FallDetector {
  private phase: FallDetectorPhase = "idle";
  private freeFallStartT: number | null = null;
  private impactT: number | null = null;
  private stillnessStartT: number | null = null;
  private stillnessSamples: number[] = [];
  private readonly cfg: FallConfig;

  constructor(cfg: FallConfig) {
    this.cfg = cfg;
  }

  reset(): void {
    this.phase = "idle";
    this.freeFallStartT = null;
    this.impactT = null;
    this.stillnessStartT = null;
    this.stillnessSamples = [];
  }

  getPhase(): FallDetectorPhase {
    return this.phase;
  }

  push(sample: MotionSample): FallDetectionEvent {
    const { t, magnitude_g } = sample;

    if (this.phase === "idle") {
      if (magnitude_g < this.cfg.free_fall_g) {
        this.phase = "free_fall";
        this.freeFallStartT = t;
      }
      return { suspected: false, reason: "idle", phase: this.phase };
    }

    if (this.phase === "free_fall") {
      const ffStart = this.freeFallStartT ?? t;
      if (magnitude_g >= this.cfg.impact_g) {
        if (t - ffStart >= this.cfg.free_fall_min_ms) {
          this.phase = "impact";
          this.impactT = t;
          this.stillnessStartT = t;
          this.stillnessSamples = [];
          return { suspected: false, reason: "impact_after_free_fall", phase: this.phase };
        }
        this.reset();
        return { suspected: false, reason: "free_fall_too_short", phase: this.phase };
      }
      if (magnitude_g >= this.cfg.free_fall_g) {
        if (t - ffStart >= this.cfg.free_fall_min_ms) {
          this.phase = "impact";
          this.impactT = t;
          this.stillnessStartT = null;
          this.stillnessSamples = [];
          return { suspected: false, reason: "awaiting_impact", phase: this.phase };
        }
        this.reset();
        return { suspected: false, reason: "free_fall_aborted", phase: this.phase };
      }
      return { suspected: false, reason: "in_free_fall", phase: this.phase };
    }

    if (this.phase === "impact") {
      const impT = this.impactT ?? t;
      if (this.stillnessStartT === null) {
        if (magnitude_g >= this.cfg.impact_g) {
          this.impactT = t;
          this.stillnessStartT = t;
          this.stillnessSamples = [];
          return { suspected: false, reason: "impact_detected", phase: this.phase };
        }
        if (t - impT > this.cfg.impact_window_ms) {
          this.reset();
          return { suspected: false, reason: "impact_window_expired", phase: this.phase };
        }
        return { suspected: false, reason: "waiting_for_impact", phase: this.phase };
      }

      if (magnitude_g >= this.cfg.impact_g) {
        this.stillnessStartT = t;
        this.stillnessSamples = [];
        return { suspected: false, reason: "secondary_impact", phase: this.phase };
      }

      this.stillnessSamples.push(magnitude_g);
      if (t - this.stillnessStartT >= this.cfg.stillness_ms) {
        const mean =
          this.stillnessSamples.reduce((a, b) => a + b, 0) /
          this.stillnessSamples.length;
        const variance =
          this.stillnessSamples.reduce((acc, v) => acc + (v - mean) ** 2, 0) /
          this.stillnessSamples.length;
        const stdDev = Math.sqrt(variance);
        if (stdDev <= this.cfg.stillness_max_g_dev) {
          this.reset();
          return {
            suspected: true,
            reason: `fall_suspected(std=${stdDev.toFixed(3)})`,
            phase: "idle",
          };
        }
        this.reset();
        return {
          suspected: false,
          reason: `recovered_motion(std=${stdDev.toFixed(3)})`,
          phase: "idle",
        };
      }
      return { suspected: false, reason: "checking_stillness", phase: this.phase };
    }

    return { suspected: false, reason: "idle", phase: this.phase };
  }
}
