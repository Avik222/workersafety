export const SEGMENT_COUNT = 20;
export const MINI_CHART_BARS = 24;

export interface MeterSegment {
  index: number;
  thresholdValue: number;
  active: boolean;
  colorClass: string;
  hex: string;
}

export interface RiskLevelThresholds {
  moderate_min: number;
  high_min: number;
  critical_min: number;
}

export function computeMeterSegments(
  score: number,
  levels: RiskLevelThresholds,
  segmentCount = SEGMENT_COUNT
): MeterSegment[] {
  const clampedScore = Math.max(0, Math.min(100, score));
  const segments: MeterSegment[] = [];
  for (let i = 0; i < segmentCount; i++) {
    const thresholdValue = ((i + 1) / segmentCount) * 100;
    const active = clampedScore >= (i / segmentCount) * 100 && clampedScore > 0;
    let colorClass = "bg-emerald-500";
    let hex = "#22c55e";
    if (thresholdValue >= levels.critical_min) {
      colorClass = "bg-red-500";
      hex = "#ef4444";
    } else if (thresholdValue >= levels.high_min) {
      colorClass = "bg-orange-500";
      hex = "#f97316";
    } else if (thresholdValue >= levels.moderate_min) {
      colorClass = "bg-amber-400";
      hex = "#f59e0b";
    }
    segments.push({
      index: i,
      thresholdValue,
      active,
      colorClass,
      hex,
    });
  }
  return segments;
}

export function pushPeakHistory(
  history: number[],
  value: number,
  maxBars: number
): number[] {
  const cap = Math.max(1, maxBars);
  const next = [...history, value];
  return next.length > cap ? next.slice(next.length - cap) : next;
}
