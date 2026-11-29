import type { WorkerStat } from "../../api/types";

interface WorkerStatsTableProps {
  stats: WorkerStat[];
  levels: {
    moderate_min: number;
    high_min: number;
    critical_min: number;
  };
}

export function WorkerStatsTable({ stats, levels }: WorkerStatsTableProps) {
  return (
    <section className="rounded-xl border border-slate-800 bg-slate-900/80 p-4">
      <h3 className="mb-3 text-xs font-semibold uppercase tracking-wider text-slate-200">
        Per-Worker Peak &amp; Mean Risk
      </h3>
      <div className="space-y-2.5">
        {stats.map((w) => {
          const barColor =
            w.peak_score >= levels.critical_min
              ? "#ef4444"
              : w.peak_score >= levels.high_min
                ? "#f97316"
                : w.peak_score >= levels.moderate_min
                  ? "#f59e0b"
                  : "#22c55e";
          return (
            <div key={w.worker_id} className="space-y-1 text-xs font-mono">
              <div className="flex items-center justify-between text-slate-200">
                <span>{w.name}</span>
                <span className="text-slate-400">
                  Peak {w.peak_score} · Mean {w.mean_score.toFixed(1)} · Incidents{" "}
                  {w.incidents}
                </span>
              </div>
              <div className="h-2 w-full overflow-hidden rounded bg-slate-800">
                <div
                  style={{
                    width: `${Math.max(2, Math.min(100, w.peak_score))}%`,
                    backgroundColor: barColor,
                  }}
                  className="h-full rounded"
                />
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}
