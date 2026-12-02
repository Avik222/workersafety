import { useState } from "react";
import { ChevronDown, ChevronUp } from "lucide-react";

import type { PublicConfig, SiteState } from "../api/types";
import { computeMeterSegments, MINI_CHART_BARS, SEGMENT_COUNT } from "../lib/meter";
import { Badge } from "../ui";

interface HudProps {
  config: PublicConfig;
  siteState: SiteState;
  peakHistory: number[];
  canvasWidth: number;
}

export function Hud({ config, siteState, peakHistory, canvasWidth }: HudProps) {
  const isNarrowCanvas = canvasWidth > 0 && canvasWidth < 640;
  const [expandedManual, setExpandedManual] = useState<boolean | null>(null);
  const isExpanded = expandedManual ?? !isNarrowCanvas;

  const { peak_worker_score, shift_score, level, workers_at_risk } = siteState.site;
  const segments = computeMeterSegments(
    peak_worker_score,
    config.risk.levels,
    SEGMENT_COUNT
  );
  const markerLeftPct = Math.max(0, Math.min(100, peak_worker_score));
  const maxBars = Math.min(MINI_CHART_BARS, config.simulation.history_ticks);
  const visibleHistory = peakHistory.slice(-maxBars);

  if (!isExpanded) {
    return (
      <div className="pointer-events-auto max-w-[40vw] sm:max-w-xs rounded-panel border border-accent/40 bg-surface-1/90 px-2.5 py-1.5 shadow-panel backdrop-blur-md">
        <div className="flex flex-wrap items-center gap-2 text-xs font-mono">
          <Badge variant="level" level={level}>
            {peak_worker_score} {level}
          </Badge>
          <span className="text-text-secondary">Risk: {workers_at_risk}</span>
          <button
            type="button"
            aria-label="Expand HUD"
            aria-expanded={false}
            onClick={() => setExpandedManual(true)}
            className="touch-target rounded p-0.5 text-text-muted hover:text-text-primary"
          >
            <ChevronDown className="h-4 w-4" />
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="pointer-events-auto w-64 max-w-[40%] min-w-[200px] rounded-panel border border-accent/40 bg-surface-1/90 p-2.5 shadow-panel backdrop-blur-md">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="text-label font-mono uppercase tracking-wider text-accent">
            Simulated Twin HUD
          </div>
          <div className="truncate text-body font-semibold text-text-primary">
            {config.app.name}
          </div>
        </div>
        <div className="flex items-center gap-1 shrink-0">
          <Badge variant="level" level={level}>
            {level}
          </Badge>
          {isNarrowCanvas && (
            <button
              type="button"
              aria-label="Collapse HUD"
              aria-expanded={true}
              onClick={() => setExpandedManual(false)}
              className="touch-target rounded p-0.5 text-text-muted hover:text-text-primary"
            >
              <ChevronUp className="h-4 w-4" />
            </button>
          )}
        </div>
      </div>

      <div className="mt-2">
        <div className="mb-1 flex items-center justify-between text-label font-mono">
          <span className="text-text-secondary">Peak risk</span>
          <span className="font-bold text-text-primary">{peak_worker_score} / 100</span>
        </div>

        <div className="relative flex gap-0.5 rounded bg-surface-0 p-0.5">
          {segments.map((seg) => (
            <div
              key={seg.index}
              className={`h-2 flex-1 rounded-[1px] transition-opacity ${seg.colorClass} ${
                seg.active ? "opacity-95" : "opacity-20"
              }`}
            />
          ))}
          <div
            style={{ left: `calc(${markerLeftPct}% - 1px)` }}
            className="absolute -top-0.5 h-3 w-0.5 bg-white shadow"
          />
        </div>
      </div>

      <div className="mt-2 grid grid-cols-2 gap-1.5 text-label font-mono">
        <div className="rounded border border-border-subtle bg-surface-2/80 px-2 py-1">
          <div className="text-text-muted">Shift</div>
          <div className="font-semibold text-accent">{shift_score.toFixed(1)}</div>
        </div>
        <div className="rounded border border-border-subtle bg-surface-2/80 px-2 py-1">
          <div className="text-text-muted">At risk</div>
          <div className="font-semibold text-level-moderate-fg">{workers_at_risk}</div>
        </div>
      </div>

      <div className="mt-2">
        <div className="mb-1 flex items-center justify-between text-label font-mono text-text-muted">
          <span>Recent peak</span>
          <span>{visibleHistory.length}t</span>
        </div>
        <div className="flex h-6 items-end gap-0.5 rounded border border-border-subtle bg-surface-0/70 px-1 py-0.5">
          {visibleHistory.length === 0 ? (
            <div className="w-full text-center text-label font-mono text-text-muted">
              --
            </div>
          ) : (
            visibleHistory.map((val, idx) => {
              const barColor =
                val >= config.risk.levels.critical_min
                  ? "bg-red-500"
                  : val >= config.risk.levels.high_min
                    ? "bg-orange-500"
                    : val >= config.risk.levels.moderate_min
                      ? "bg-amber-400"
                      : "bg-emerald-500";
              const heightPct = Math.max(8, Math.min(100, val));
              return (
                <div
                  key={idx}
                  style={{ height: `${heightPct}%` }}
                  className={`flex-1 rounded-t-[1px] ${barColor}`}
                />
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
