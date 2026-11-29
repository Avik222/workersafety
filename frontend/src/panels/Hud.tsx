import type { PublicConfig, SiteState } from "../api/types";
import { LEVEL_STYLES } from "../lib/levels";
import { computeMeterSegments, MINI_CHART_BARS, SEGMENT_COUNT } from "../lib/meter";

interface HudProps {
  config: PublicConfig;
  siteState: SiteState;
  peakHistory: number[];
}

export function Hud({ config, siteState, peakHistory }: HudProps) {
  const { peak_worker_score, shift_score, level, workers_at_risk } = siteState.site;
  const levelStyle = LEVEL_STYLES[level];
  const segments = computeMeterSegments(
    peak_worker_score,
    config.risk.levels,
    SEGMENT_COUNT
  );
  const markerLeftPct = Math.max(0, Math.min(100, peak_worker_score));
  const maxBars = Math.min(MINI_CHART_BARS, config.simulation.history_ticks);
  const visibleHistory = peakHistory.slice(-maxBars);

  return (
    <div className="pointer-events-none w-72 rounded-xl border border-cyan-500/40 bg-slate-950/85 p-3 shadow-xl backdrop-blur-md">
      <div className="flex items-start justify-between gap-2">
        <div>
          <div className="text-[10px] font-mono uppercase tracking-wider text-cyan-400">
            Simulated Twin HUD
          </div>
          <div className="text-xs font-semibold text-slate-100 leading-tight">
            {config.app.name}
          </div>
        </div>
        <span
          className={`shrink-0 rounded border px-1.5 py-0.5 text-[10px] font-mono font-bold ${levelStyle.bgClass} ${levelStyle.borderClass} ${levelStyle.textClass}`}
        >
          {level}
        </span>
      </div>

      <div className="mt-2.5">
        <div className="mb-1 flex items-center justify-between text-[11px] font-mono">
          <span className="text-slate-300">Peak worker risk</span>
          <span className="font-bold text-white">{peak_worker_score} / 100</span>
        </div>

        <div className="relative flex gap-0.5 rounded bg-slate-900 p-0.5">
          {segments.map((seg) => (
            <div
              key={seg.index}
              className={`h-2.5 flex-1 rounded-[1px] transition-opacity ${seg.colorClass} ${
                seg.active ? "opacity-95" : "opacity-20"
              }`}
            />
          ))}
          <div
            style={{ left: `calc(${markerLeftPct}% - 1px)` }}
            className="absolute -top-0.5 h-4 w-0.5 bg-white shadow"
          />
        </div>
      </div>

      <div className="mt-2.5 grid grid-cols-2 gap-2 text-[11px] font-mono">
        <div className="rounded border border-slate-800 bg-slate-900/80 px-2 py-1">
          <div className="text-[10px] text-slate-400">Shift score</div>
          <div className="font-semibold text-cyan-300">{shift_score.toFixed(1)}</div>
        </div>
        <div className="rounded border border-slate-800 bg-slate-900/80 px-2 py-1">
          <div className="text-[10px] text-slate-400">Workers at risk</div>
          <div className="font-semibold text-amber-300">{workers_at_risk}</div>
        </div>
      </div>

      <div className="mt-2.5">
        <div className="mb-1 flex items-center justify-between text-[10px] font-mono text-slate-400">
          <span>Recent site peak</span>
          <span>{visibleHistory.length} ticks</span>
        </div>
        <div className="flex h-8 items-end gap-0.5 rounded border border-slate-800 bg-slate-900/60 px-1 py-1">
          {visibleHistory.length === 0 ? (
            <div className="w-full text-center text-[10px] font-mono text-slate-600">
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
