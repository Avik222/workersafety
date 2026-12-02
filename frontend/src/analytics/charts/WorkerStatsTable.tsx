import type { WorkerStat } from "../../api/types";
import { Panel, PanelHeader } from "../../ui";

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
    <Panel className="p-4">
      <PanelHeader title="Per-Worker Peak & Mean Risk" />
      <p className="sr-only">
        Per-worker peak risk scores:{" "}
        {stats.map((w) => `${w.name} peak ${w.peak_score}`).join(", ")}.
      </p>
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
            <div key={w.worker_id} className="space-y-1 text-label font-mono">
              <div className="flex flex-wrap items-center justify-between gap-1 text-text-primary">
                <span>{w.name}</span>
                <span className="text-text-muted">
                  Peak {w.peak_score} · Mean {w.mean_score.toFixed(1)} · Incidents{" "}
                  {w.incidents}
                </span>
              </div>
              <div className="h-2 w-full overflow-hidden rounded bg-surface-0">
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
    </Panel>
  );
}
