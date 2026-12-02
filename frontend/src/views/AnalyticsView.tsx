import { useCallback, useEffect, useState } from "react";

import { ArchitectureDiagram } from "../analytics/ArchitectureDiagram";
import { BenchmarkPanel } from "../analytics/BenchmarkPanel";
import { BarList } from "../analytics/charts/BarList";
import { RiskTimeline } from "../analytics/charts/RiskTimeline";
import { SegmentBar } from "../analytics/charts/SegmentBar";
import { WorkerStatsTable } from "../analytics/charts/WorkerStatsTable";
import {
  getAnalyticsArchitecture,
  getAnalyticsBenchmarks,
  getAnalyticsSummary,
} from "../api/client";
import { usePublicConfig } from "../api/stream";
import type { AnalyticsSummary, Architecture, Benchmarks } from "../api/types";
import { Panel, Skeleton } from "../ui";

const POLL_TICK_MULTIPLIER = 8;

export function AnalyticsView() {
  const { config, loading, error } = usePublicConfig();
  const [summary, setSummary] = useState<AnalyticsSummary | null>(null);
  const [architecture, setArchitecture] = useState<Architecture | null>(null);
  const [benchmarks, setBenchmarks] = useState<Benchmarks | null>(null);
  const [refreshingBench, setRefreshingBench] = useState(false);

  const fetchBenchmarks = useCallback(async () => {
    setRefreshingBench(true);
    try {
      const data = await getAnalyticsBenchmarks();
      setBenchmarks(data);
    } catch {
      return;
    } finally {
      setRefreshingBench(false);
    }
  }, []);

  useEffect(() => {
    void fetchBenchmarks();
  }, [fetchBenchmarks]);

  useEffect(() => {
    if (!config) return;
    let cancelled = false;

    const pollLive = async () => {
      try {
        const [sum, arch] = await Promise.all([
          getAnalyticsSummary(),
          getAnalyticsArchitecture(),
        ]);
        if (!cancelled) {
          setSummary(sum);
          setArchitecture(arch);
        }
      } catch {
        return;
      }
    };

    void pollLive();
    const intervalMs = Math.max(
      500,
      Math.round((1000 / config.simulation.tick_hz) * POLL_TICK_MULTIPLIER)
    );
    const id = window.setInterval(() => {
      void pollLive();
    }, intervalMs);

    return () => {
      cancelled = true;
      window.clearInterval(id);
    };
  }, [config]);

  if (loading) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-56" />
        <Skeleton className="h-52" />
      </div>
    );
  }

  if (error || !config) {
    return (
      <Panel className="border-level-critical/40 bg-level-critical-bg text-body font-mono text-level-critical-fg">
        Failed to load configuration: {error ?? "Unknown error"}
      </Panel>
    );
  }

  return (
    <div className="space-y-4">
      {architecture && <ArchitectureDiagram architecture={architecture} />}

      {summary && (
        <div className="space-y-4">
          <RiskTimeline
            history={summary.history}
            zones={config.site.zones}
            levels={config.risk.levels}
          />

          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
            <BarList
              title={`Incidents by Type (total ${summary.totals.incidents})`}
              counts={summary.by_type}
              emptyHint="No incidents logged yet. Switch to Digital Twin and click Gas leak, Worker fall, or SOS pressed."
            />
            <SegmentBar
              title={`Incidents by Severity (${summary.totals.unacknowledged} unack)`}
              bySeverity={summary.by_severity}
              emptyHint="No incidents logged yet. Trigger a scenario or drag a worker into a danger zone."
            />
            <WorkerStatsTable
              stats={summary.worker_stats}
              levels={config.risk.levels}
            />
          </div>
        </div>
      )}

      <BenchmarkPanel
        benchmarks={benchmarks}
        refreshing={refreshingBench}
        onRefresh={() => void fetchBenchmarks()}
      />
    </div>
  );
}
