import { useState } from "react";

import type { AnalyticsHistoryPoint, PublicZoneConfig } from "../../api/types";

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
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);

  if (history.length < 2) {
    return (
      <section className="rounded-xl border border-slate-800 bg-slate-900/80 p-4">
        <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-200">
          Risk Timeline
        </h3>
        <p className="mt-4 text-xs text-slate-400">
          Waiting for simulation ticks to populate the risk timeline. Switch to the Digital Twin tab and trigger a scenario like <strong className="text-slate-200">Gas leak</strong> or <strong className="text-slate-200">Heat wave</strong> to see peaks.
        </p>
      </section>
    );
  }

  const width = 680;
  const height = 220;
  const padLeft = 36;
  const padRight = 14;
  const padTop = 12;
  const padBottom = 24;
  const plotW = width - padLeft - padRight;
  const plotH = height - padTop - padBottom;

  const toX = (idx: number) =>
    padLeft + (idx / Math.max(1, history.length - 1)) * plotW;
  const toY = (val: number) =>
    padTop + plotH - (Math.max(0, Math.min(100, val)) / 100) * plotH;

  const buildPath = (extractor: (pt: AnalyticsHistoryPoint) => number) =>
    history
      .map((pt, idx) => `${idx === 0 ? "M" : "L"} ${toX(idx).toFixed(1)} ${toY(extractor(pt)).toFixed(1)}`)
      .join(" ");

  const hovered = hoverIdx !== null ? history[hoverIdx] ?? null : null;

  return (
    <section className="rounded-xl border border-slate-800 bg-slate-900/80 p-4">
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-200">
          Risk Timeline ({history.length} ticks)
        </h3>
        <div className="flex flex-wrap items-center gap-3 text-[11px] font-mono">
          <span className="inline-flex items-center gap-1 text-white">
            <span className="h-2 w-3 bg-white inline-block" /> Site Peak
          </span>
          <span className="inline-flex items-center gap-1 text-cyan-300">
            <span className="h-2 w-3 bg-cyan-400 inline-block" /> Shift Mean
          </span>
          {zones.map((z) => (
            <span key={z.id} className="inline-flex items-center gap-1 text-slate-300">
              <span
                style={{ backgroundColor: z.color }}
                className="h-2 w-3 inline-block"
              />
              {z.name}
            </span>
          ))}
        </div>
      </div>

      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="w-full"
        onMouseLeave={() => setHoverIdx(null)}
        onMouseMove={(e) => {
          const rect = e.currentTarget.getBoundingClientRect();
          const relX = ((e.clientX - rect.left) / rect.width) * width;
          const clamped = Math.max(padLeft, Math.min(padLeft + plotW, relX));
          const idx = Math.round(((clamped - padLeft) / plotW) * (history.length - 1));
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
                fontSize="10"
                fontFamily="monospace"
              >
                {val}
              </text>
            </g>
          )
        )}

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
        <div className="mt-1.5 flex flex-wrap gap-3 text-[11px] font-mono text-slate-300">
          <span>Tick #{hovered.tick}</span>
          <span className="text-white">Peak: {hovered.site_peak}</span>
          <span className="text-cyan-300">Shift: {hovered.shift_score.toFixed(1)}</span>
          {zones.map((z) => (
            <span key={z.id}>
              {z.name}: {hovered.zones[z.id] ?? 0}
            </span>
          ))}
        </div>
      )}
    </section>
  );
}
