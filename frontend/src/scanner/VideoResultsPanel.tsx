import { AlertTriangle, CheckCircle2, Download, HelpCircle, Play, ShieldAlert } from "lucide-react";

import type { PpeEvidence, PpeStatus, VideoResult } from "../api/types";
import { Badge, Button, EmptyState, Panel, PanelHeader, Stat } from "../ui";
import { formatVideoTime } from "./videoUtils";

interface VideoResultsPanelProps {
  result: VideoResult | null;
  error: string | null;
  onSeek: (t: number) => void;
  onExportJson: () => void;
}

function formatEvidence(status: PpeStatus, evidence: PpeEvidence): string {
  if (status === "unknown") {
    return "unknown";
  }
  if (evidence === "color_heuristic") {
    return `${status} (colour check)`;
  }
  if (evidence === "inferred_absence") {
    return `${status} (inferred)`;
  }
  return `${status} (detected)`;
}

function StatusCell({ status, evidence }: { status: PpeStatus; evidence: PpeEvidence }) {
  const icon =
    status === "worn" ? (
      <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" />
    ) : status === "missing" ? (
      <AlertTriangle className="h-3.5 w-3.5 text-red-400" />
    ) : (
      <HelpCircle className="h-3.5 w-3.5 text-slate-400" />
    );

  return (
    <span className="inline-flex items-center gap-1 text-xs">
      {icon}
      <span>{formatEvidence(status, evidence)}</span>
    </span>
  );
}

export function VideoResultsPanel({
  result,
  error,
  onSeek,
  onExportJson,
}: VideoResultsPanelProps) {
  if (error) {
    return (
      <Panel>
        <div className="flex items-start gap-2 rounded-control border border-red-500/40 bg-red-950/40 p-3 text-xs text-red-200">
          <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-red-400" />
          <div>
            <div className="font-semibold">Video analysis failed</div>
            <div className="mt-0.5 text-red-300">{error}</div>
          </div>
        </div>
      </Panel>
    );
  }

  if (!result) {
    return (
      <Panel>
        <EmptyState
          title="No video results yet"
          description="Upload a short clip, optionally draw danger zones on a frame, and click Analyse."
        />
      </Panel>
    );
  }

  if (result.summary.unique_persons === 0) {
    return (
      <Panel>
        <EmptyState
          title="No people detected"
          description="No tracked persons met the detection threshold. Try lowering confidence or using a clearer clip."
        />
      </Panel>
    );
  }

  const { summary, tracks, events, timings, video } = result;
  const peakLevel =
    summary.peak_scene_score >= 80
      ? "CRITICAL"
      : summary.peak_scene_score >= 60
      ? "HIGH"
      : summary.peak_scene_score >= 35
      ? "MODERATE"
      : "LOW";

  return (
    <div className="space-y-3">
      <Panel>
        <PanelHeader
          title="Video Summary"
          actions={
            <Button variant="secondary" size="sm" onClick={onExportJson}>
              <Download className="h-3.5 w-3.5" />
              <span>Export JSON</span>
            </Button>
          }
        />

        <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3">
          <Stat label="Unique persons" value={String(summary.unique_persons)} />
          <Stat label="Episodes" value={String(summary.violation_episodes)} />
          <div className="rounded-control border border-border-subtle bg-surface-2 px-2.5 py-2">
            <div className="text-[11px] text-text-muted">Peak scene risk</div>
            <div className="mt-0.5 flex items-center gap-1.5">
              <span className="font-mono text-base font-bold text-text-primary">
                {summary.peak_scene_score}
              </span>
              <Badge variant="level" level={peakLevel}>
                {peakLevel}
              </Badge>
            </div>
          </div>
          <Stat label="Zone dwell" value={`${summary.total_zone_dwell_s.toFixed(1)}s`} />
          <Stat label="Sampled frames" value={String(video.sampled_frames)} />
          <Stat label="p50 / frame" value={`${timings.per_frame_ms_p50.toFixed(0)} ms`} />
        </div>

        {Object.keys(summary.violations_by_type).length > 0 && (
          <div className="mt-2 flex flex-wrap gap-1.5 text-xs">
            {Object.entries(summary.violations_by_type).map(([type, count]) => (
              <Badge key={type} variant="neutral">
                {type}: {count}
              </Badge>
            ))}
          </div>
        )}
      </Panel>

      <Panel>
        <PanelHeader title="Tracked Persons" />
        <div className="mt-2 overflow-x-auto">
          <table className="w-full min-w-[460px] text-left text-xs">
            <thead className="border-b border-border-subtle text-text-muted">
              <tr>
                <th className="py-1.5 pr-2">Track</th>
                <th className="py-1.5 pr-2">Span</th>
                <th className="py-1.5 pr-2">Helmet</th>
                <th className="py-1.5 pr-2">Vest</th>
                <th className="py-1.5 pr-2">Dwell</th>
                <th className="py-1.5">Peak</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border-subtle/60">
              {tracks.map((tr) => {
                const dwellSum = Object.values(tr.zone_dwell_s).reduce((a, b) => a + b, 0);
                return (
                  <tr key={tr.id} className="hover:bg-surface-2/60">
                    <td className="py-1.5 pr-2 font-mono font-semibold text-accent">
                      #{tr.id}
                    </td>
                    <td className="py-1.5 pr-2 font-mono text-text-secondary">
                      {formatVideoTime(tr.first_t)}-{formatVideoTime(tr.last_t)}
                    </td>
                    <td className="py-1.5 pr-2">
                      <StatusCell status={tr.helmet} evidence={tr.helmet_evidence} />
                    </td>
                    <td className="py-1.5 pr-2">
                      <StatusCell status={tr.vest} evidence={tr.vest_evidence} />
                    </td>
                    <td className="py-1.5 pr-2 font-mono text-text-secondary">
                      {dwellSum.toFixed(1)}s
                    </td>
                    <td className="py-1.5">
                      <Badge variant="level" level={tr.level}>
                        {tr.peak_score}
                      </Badge>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Panel>

      <Panel>
        <PanelHeader title="Violation Episodes" />
        {events.length === 0 ? (
          <div className="mt-2 text-xs text-text-muted">No violation episodes detected.</div>
        ) : (
          <div className="mt-2 max-h-56 space-y-1.5 overflow-y-auto pr-1">
            {events.map((ev, idx) => (
              <div
                key={`${ev.track_id}-${ev.type}-${ev.start_t}-${idx}`}
                className="flex items-center justify-between gap-2 rounded-control border border-border-subtle bg-surface-2 px-2.5 py-1.5 text-xs"
              >
                <div className="min-w-0">
                  <span className="font-mono font-semibold text-accent">#{ev.track_id}</span>{" "}
                  <span className="font-medium text-text-primary">{ev.type}</span>
                  {ev.zone_id ? (
                    <span className="text-text-muted"> ({ev.zone_id})</span>
                  ) : null}
                  <div className="font-mono text-[11px] text-text-muted">
                    {formatVideoTime(ev.start_t)} - {formatVideoTime(ev.end_t)}
                  </div>
                </div>
                <Button variant="ghost" size="sm" onClick={() => onSeek(ev.start_t)}>
                  <Play className="h-3 w-3" />
                  <span>Seek</span>
                </Button>
              </div>
            ))}
          </div>
        )}
      </Panel>
    </div>
  );
}
