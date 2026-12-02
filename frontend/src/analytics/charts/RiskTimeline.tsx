import { useEffect, useRef, useState } from "react";

import type { AnalyticsHistoryPoint, PublicZoneConfig } from "../../api/types";
import { EmptyState, Panel, PanelHeader } from "../../ui";

interface RiskTimelineProps {
  history: AnalyticsHistoryPoint[];
  zones: PublicZoneConfig[];
  levels: {
    moderate_min: number;
    high_min: number;
    critical_min: number;
  };
}

export function RiskTimeline({ history, zones, levels }: RiskTimelineProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [containerWidth, setContainerWidth] = useState(680);
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);

  useEffect(() => {
    const el = containerRef.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver((entries) => {
      for (const entry of entries) {
        setContainerWidth(Math.max(280, Math.round(entry.contentRect.width)));
      }
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  if (history.length < 2) {
    return (
      <Panel className="p-4">
        <PanelHeader title="Risk Timeline" />
        <EmptyState
          title="Waiting for simulation ticks"
          description="Switch to the Digital Twin tab and click Gas leak or Heat wave to populate risk spikes."
        />
      </Panel>
    );
  }

  const width = Math.max(320, containerWidth);
  const height = 220;
  const padLeft = 36;
  const padRight = 14;
  const padTop = 12;
  const padBottom = 26;
  const plotW = width - padLeft - padRight;
  const plotH = height - padTop - padBottom;

  const toX = (idx: number) =>
    padLeft + (idx / Math.max(1, history.length - 1)) * plotW;
  const toY = (val: number) =>
    padTop + plotH - (Math.max(0, Math.min(100, val)) / 100) * plotH;

  const buildPath = (extractor: (pt: AnalyticsHistoryPoint) => number) =>
    history
      .map(
        (pt, idx) =>
          `${idx === 0 ? "M" : "L"} ${toX(idx).toFixed(1)} ${toY(
            extractor(pt)
          ).toFixed(1)}`
      )
      .join(" ");

  const xTickTarget = width < 440 ? 3 : width < 720 ? 5 : 7;
  const xTickIndices = Array.from({ length: xTickTarget }, (_, i) =>
    Math.round((i / Math.max(1, xTickTarget - 1)) * (history.length - 1))
  );

  const latest = history[history.length - 1];
  const peakMax = Math.max(...history.map((pt) => pt.site_peak));
  const hovered = hoverIdx !== null ? history[hoverIdx] ?? null : null;

  return (
    <Panel className="p-4">
      <div ref={containerRef}>
        <PanelHeader
          title={`Risk Timeline (${history.length} ticks)`}
          actions={
            <div className="flex flex-wrap items-center gap-3 text-label font-mono">
              <span className="inline-flex items-center gap-1 text-text-primary">
                <span className="h-2 w-3 bg-white inline-block" /> Site Peak
              </span>
              <span className="inline-flex items-center gap-1 text-accent">
                <span className="h-2 w-3 bg-cyan-400 inline-block" /> Shift Mean
              </span>
              {zones.map((z) => (
                <span
                  key={z.id}
                  className="inline-flex items-center gap-1 text-text-secondary"
                >
                  <span
                    style={{ backgroundColor: z.color }}
                    className="h-2 w-3 inline-block"
                  />
                  {z.name}
                </span>
              ))}
            </div>
          }
        />

        <p className="sr-only">
          Risk timeline over {history.length} ticks. Maximum site peak score{" "}
          {peakMax}, latest site peak {latest.site_peak}, latest shift score{" "}
          {latest.shift_score.toFixed(1)}.
        </p>

        <svg
          viewBox={`0 0 ${width} ${height}`}
          className="w-full"
          role="img"
          aria-label={`Risk timeline across ${history.length} ticks`}
          onMouseLeave={() => setHoverIdx(null)}
          onMouseMove={(e) => {
            const rect = e.currentTarget.getBoundingClientRect();
            const relX = ((e.clientX - rect.left) / rect.width) * width;
            const clamped = Math.max(padLeft, Math.min(padLeft + plotW, relX));
            const idx = Math.round(
              ((clamped - padLeft) / plotW) * (history.length - 1)
            );
            setHoverIdx(idx);
          }}
        >
          <rect
            x={padLeft}
            y={toY(100)}
            width={plotW}
            height={toY(levels.critical_min) - toY(100)}
            fill="rgba(239, 68, 68, 0.12)"
          />
          <rect
            x={padLeft}
            y={toY(levels.critical_min)}
            width={plotW}
            height={toY(levels.high_min) - toY(levels.critical_min)}
            fill="rgba(249, 115, 22, 0.10)"
          />
          <rect
            x={padLeft}
            y={toY(levels.high_min)}
            width={plotW}
            height={toY(levels.moderate_min) - toY(levels.high_min)}
            fill="rgba(245, 158, 11, 0.08)"
          />
          <rect
            x={padLeft}
            y={toY(levels.moderate_min)}
            width={plotW}
            height={toY(0) - toY(levels.moderate_min)}
            fill="rgba(34, 197, 94, 0.06)"
          />

          {[0, levels.moderate_min, levels.high_min, levels.critical_min, 100].map(
            (val) => (
              <g key={val}>
                <line
                  x1={padLeft}
                  y1={toY(val)}
                  x2={padLeft + plotW}
                  y2={toY(val)}
                  stroke="#334155"
                  strokeDasharray="3 3"
                />
                <text
                  x={padLeft - 6}
                  y={toY(val) + 3}
                  textAnchor="end"
                  fill="#94a3b8"
                  fontSize="11"
                  fontFamily="monospace"
                >
                  {val}
                </text>
              </g>
            )
          )}

          {xTickIndices.map((idx) => (
            <text
              key={idx}
              x={toX(idx)}
              y={height - 6}
              textAnchor="middle"
              fill="#94a3b8"
              fontSize="11"
              fontFamily="monospace"
            >
              #{history[idx].tick}
            </text>
          ))}

          {zones.map((z) => (
            <path
              key={z.id}
              d={buildPath((pt) => pt.zones[z.id] ?? 0)}
              fill="none"
              stroke={z.color}
              strokeWidth="1.5"
              strokeOpacity="0.85"
            />
          ))}

          <path
            d={buildPath((pt) => pt.shift_score)}
            fill="none"
            stroke="#22d3ee"
            strokeWidth="2"
            strokeDasharray="5 3"
          />
          <path
            d={buildPath((pt) => pt.site_peak)}
            fill="none"
            stroke="#ffffff"
            strokeWidth="2.5"
          />

          {hoverIdx !== null && hovered && (
            <line
              x1={toX(hoverIdx)}
              y1={padTop}
              x2={toX(hoverIdx)}
              y2={padTop + plotH}
              stroke="#94a3b8"
              strokeWidth="1"
            />
          )}
        </svg>

        {hovered && (
          <div className="mt-1.5 flex flex-wrap gap-3 text-label font-mono text-text-secondary">
            <span>Tick #{hovered.tick}</span>
            <span className="text-text-primary">Peak: {hovered.site_peak}</span>
            <span className="text-accent">
              Shift: {hovered.shift_score.toFixed(1)}
            </span>
            {zones.map((z) => (
              <span key={z.id}>
                {z.name}: {hovered.zones[z.id] ?? 0}
              </span>
            ))}
          </div>
        )}
      </div>
    </Panel>
  );
}
