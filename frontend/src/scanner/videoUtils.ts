import type {
  PpeEvidence,
  RiskLevel,
  VideoEvent,
  VideoEventType,
  VideoFrameResult,
} from "../api/types";
import type { OverlayLayers } from "./overlays";

export interface TimelineSegment {
  type: VideoEventType;
  trackId: number;
  startT: number;
  endT: number;
  leftPct: number;
  widthPct: number;
  zoneId?: string | null;
}

export interface TimelineTrackRow {
  trackId: number;
  segments: TimelineSegment[];
}

export interface VideoOverlayInstruction {
  kind: "person" | "ppe";
  bbox: [number, number, number, number];
  color: string;
  dashed: boolean;
  label: string;
  inZone: boolean;
}

export function findNearestSampledFrame(
  frames: VideoFrameResult[],
  t: number
): VideoFrameResult | null {
  if (frames.length === 0) {
    return null;
  }
  if (t <= frames[0].t) {
    return frames[0];
  }
  let chosen = frames[0];
  for (let i = 1; i < frames.length; i += 1) {
    if (frames[i].t <= t) {
      chosen = frames[i];
    } else {
      break;
    }
  }
  return chosen;
}

export function formatVideoTime(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) {
    return "0:00.0";
  }
  const mins = Math.floor(seconds / 60);
  const secs = seconds - mins * 60;
  const secStr = secs.toFixed(1).padStart(4, "0");
  return `${mins}:${secStr}`;
}

export function validateVideoFile(
  file: { type: string; size: number },
  limits: { allowed_types: string[]; max_upload_mb: number }
): string | null {
  if (file.type && !limits.allowed_types.includes(file.type)) {
    return `Unsupported video type (${file.type}). Allowed: ${limits.allowed_types.join(", ")}`;
  }
  const maxBytes = limits.max_upload_mb * 1024 * 1024;
  if (file.size > maxBytes) {
    return `Video exceeds maximum upload size of ${limits.max_upload_mb} MB`;
  }
  return null;
}

export function validateVideoDuration(
  durationSeconds: number,
  maxDurationSeconds: number
): string | null {
  if (!Number.isFinite(durationSeconds) || durationSeconds <= 0) {
    return "Could not read video duration. Try an H.264 MP4 file.";
  }
  if (durationSeconds > maxDurationSeconds) {
    return `Video duration (${durationSeconds.toFixed(1)}s) exceeds limit of ${maxDurationSeconds}s.`;
  }
  return null;
}

export function mapEventsToTimelineSegments(
  events: VideoEvent[],
  durationSeconds: number
): TimelineTrackRow[] {
  const safeDuration = Math.max(0.1, durationSeconds);
  const byTrack = new Map<number, TimelineSegment[]>();

  for (const ev of events) {
    const leftPct = Math.max(0, Math.min(100, (ev.start_t / safeDuration) * 100));
    const rawWidth = ((ev.end_t - ev.start_t) / safeDuration) * 100;
    const widthPct = Math.max(1.5, Math.min(100 - leftPct, rawWidth));
    const list = byTrack.get(ev.track_id) ?? [];
    list.push({
      type: ev.type,
      trackId: ev.track_id,
      startT: ev.start_t,
      endT: ev.end_t,
      leftPct,
      widthPct,
      zoneId: ev.zone_id,
    });
    byTrack.set(ev.track_id, list);
  }

  return Array.from(byTrack.entries())
    .sort((a, b) => a[0] - b[0])
    .map(([trackId, segments]) => ({ trackId, segments }));
}

function isDerivedEvidence(evidence: PpeEvidence): boolean {
  return evidence === "color_heuristic" || evidence === "inferred_absence";
}

export function buildVideoFrameOverlayInstructions(
  frame: VideoFrameResult,
  layers: OverlayLayers,
  levelColors: Record<RiskLevel, string>
): VideoOverlayInstruction[] {
  const instructions: VideoOverlayInstruction[] = [];

  if (layers.persons) {
    for (const p of frame.persons) {
      const dashed =
        isDerivedEvidence(p.helmet_evidence) || isDerivedEvidence(p.vest_evidence);
      instructions.push({
        kind: "person",
        bbox: p.bbox,
        color: levelColors[p.risk.level],
        dashed,
        label: `#${p.track_id} ${p.risk.score}`,
        inZone: p.zone_ids.length > 0,
      });
    }
  }

  if (layers.ppe) {
    for (const box of frame.ppe_boxes) {
      const isViolation = box.role === "no_helmet" || box.role === "no_vest";
      if (isViolation && !layers.violations) {
        continue;
      }
      const color = isViolation ? "#ef4444" : "#22c55e";
      instructions.push({
        kind: "ppe",
        bbox: box.bbox,
        color,
        dashed: false,
        label: `${box.role} ${(box.confidence * 100).toFixed(0)}%`,
        inZone: false,
      });
    }
  }

  return instructions;
}
