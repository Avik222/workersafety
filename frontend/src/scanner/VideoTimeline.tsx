import type { VideoEvent } from "../api/types";
import { formatVideoTime, mapEventsToTimelineSegments } from "./videoUtils";

interface VideoTimelineProps {
  events: VideoEvent[];
  duration: number;
  currentTime: number;
  onSeek: (t: number) => void;
}

const EVENT_COLORS: Record<string, string> = {
  no_helmet: "bg-red-500",
  no_vest: "bg-orange-500",
  in_danger_zone: "bg-amber-400",
};

export function VideoTimeline({
  events,
  duration,
  currentTime,
  onSeek,
}: VideoTimelineProps) {
  const rows = mapEventsToTimelineSegments(events, duration);
  const playheadPct =
    duration > 0 ? Math.max(0, Math.min(100, (currentTime / duration) * 100)) : 0;

  if (rows.length === 0) {
    return (
      <div className="rounded-panel border border-border-subtle bg-surface-1 px-3 py-2 text-xs text-text-muted">
        No violation episodes recorded in this clip.
      </div>
    );
  }

  return (
    <div className="rounded-panel border border-border-subtle bg-surface-1 p-3">
      <div className="mb-2 flex items-center justify-between text-xs">
        <span className="font-semibold text-text-primary">Track Timeline</span>
        <div className="flex items-center gap-3 text-[11px] text-text-muted">
          <span className="inline-flex items-center gap-1">
            <span className="h-2 w-2 rounded-sm bg-red-500" />
            No helmet
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="h-2 w-2 rounded-sm bg-orange-500" />
            No vest
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="h-2 w-2 rounded-sm bg-amber-400" />
            In zone
          </span>
        </div>
      </div>

      <div className="space-y-1.5">
        {rows.map((row) => (
          <div key={row.trackId} className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => onSeek(row.segments[0]?.startT ?? 0)}
              className="w-12 shrink-0 text-left font-mono text-xs text-accent hover:underline"
            >
              #{row.trackId}
            </button>
            <div className="relative h-5 flex-1 overflow-hidden rounded border border-border-subtle bg-surface-2">
              {row.segments.map((seg, idx) => (
                <button
                  key={`${seg.type}-${seg.startT}-${idx}`}
                  type="button"
                  title={`${seg.type} (${formatVideoTime(seg.startT)} - ${formatVideoTime(seg.endT)})`}
                  onClick={() => onSeek(seg.startT)}
                  style={{ left: `${seg.leftPct}%`, width: `${seg.widthPct}%` }}
                  className={`absolute top-0.5 bottom-0.5 rounded-sm opacity-85 hover:opacity-100 ${
                    EVENT_COLORS[seg.type] ?? "bg-cyan-400"
                  }`}
                />
              ))}
              <div
                style={{ left: `${playheadPct}%` }}
                className="pointer-events-none absolute top-0 bottom-0 w-0.5 bg-white shadow"
              />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
