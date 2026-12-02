import { RefreshCw } from "lucide-react";

import type { Benchmarks, LatencyPercentileStats } from "../api/types";
import { Badge, Button, Panel, PanelHeader, Skeleton, Stat } from "../ui";

interface BenchmarkPanelProps {
  benchmarks: Benchmarks | null;
  refreshing: boolean;
  onRefresh: () => void;
}

function formatPct(val: number | null | undefined): string {
  if (val === null || val === undefined) return "--";
  return `${(val * 100).toFixed(2)}%`;
}

function LatencyCard({
  title,
  stats,
}: {
  title: string;
  stats: LatencyPercentileStats;
}) {
  return (
    <Stat
      label={title}
      value={
        <div className="flex items-baseline justify-between gap-2">
          <span>
            p50:{" "}
            <strong className="text-accent">
              {stats.p50 !== null ? `${stats.p50} ms` : "--"}
            </strong>
          </span>
          <span>
            p95:{" "}
            <strong className="text-level-moderate-fg">
              {stats.p95 !== null ? `${stats.p95} ms` : "--"}
            </strong>
          </span>
        </div>
      }
      sublabel={`n = ${stats.n}`}
    />
  );
}

export function BenchmarkPanel({
  benchmarks,
  refreshing,
  onRefresh,
}: BenchmarkPanelProps) {
  if (!benchmarks) {
    return (
      <Panel className="p-4">
        <PanelHeader title="Benchmarks & Honest Metrics" />
        <Skeleton className="h-40" />
      </Panel>
    );
  }

  const { literature, hazard_model, runtime, vision_model, vision_eval } =
    benchmarks;
  const hazardRows = hazard_model.available
    ? [
        {
          metric: "Precision",
          rf: formatPct(hazard_model.precision),
          rule: formatPct(hazard_model.rule_baseline?.precision),
        },
        {
          metric: "Recall",
          rf: formatPct(hazard_model.recall),
          rule: formatPct(hazard_model.rule_baseline?.recall),
        },
        {
          metric: "F1 Score",
          rf: formatPct(hazard_model.f1),
          rule: formatPct(hazard_model.rule_baseline?.f1),
        },
        {
          metric: "False Alarm Rate",
          rf: formatPct(hazard_model.false_alarm_rate),
          rule: formatPct(hazard_model.rule_baseline?.false_alarm_rate),
        },
      ]
    : [];

  return (
    <Panel className="space-y-4 p-4">
      <PanelHeader
        title="Benchmarks & Honest Metrics"
        actions={
          <Button
            variant="secondary"
            size="sm"
            onClick={onRefresh}
            disabled={refreshing}
          >
            <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? "animate-spin" : ""}`} />
            <span>Refresh benchmarks</span>
          </Button>
        }
      />

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <div className="rounded-panel border border-border-subtle bg-surface-0/70 p-3">
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-text-primary">
              Literature Benchmarks (Cited)
            </h3>
            <span className="text-label font-mono text-level-moderate-fg">
              Published on external datasets, not measured here
            </span>
          </div>

          <div className="space-y-2 sm:hidden">
            {literature.map((row) => (
              <div
                key={row.ref}
                className="rounded-control border border-border-subtle bg-surface-2/70 p-2.5 text-body"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-accent">{row.ref}</span>
                  <span className="font-mono font-semibold text-level-low-fg">
                    {row.metric}: {row.value}
                    {row.unit}
                  </span>
                </div>
                <div className="mt-1 text-text-primary">{row.name}</div>
                <div className="mt-0.5 text-label text-text-muted">{row.note}</div>
              </div>
            ))}
          </div>

          <div className="hidden sm:block overflow-x-auto">
            <table className="w-full text-left text-body">
              <thead>
                <tr className="border-b border-border-subtle font-mono text-label text-text-muted">
                  <th className="py-1.5 pr-2">Ref</th>
                  <th className="py-1.5 pr-2">Method</th>
                  <th className="py-1.5 pr-2">Metric</th>
                  <th className="py-1.5 text-right">Value</th>
                </tr>
              </thead>
              <tbody>
                {literature.map((row) => (
                  <tr
                    key={row.ref}
                    className="border-b border-border-subtle/60 text-text-primary"
                  >
                    <td className="py-1.5 pr-2 font-mono text-accent">{row.ref}</td>
                    <td className="py-1.5 pr-2">
                      <div>{row.name}</div>
                      <div className="text-label text-text-muted">{row.note}</div>
                    </td>
                    <td className="py-1.5 pr-2 font-mono">{row.metric}</td>
                    <td className="py-1.5 text-right font-mono font-semibold text-level-low-fg">
                      {row.value}
                      {row.unit}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        <div className="rounded-panel border border-border-subtle bg-surface-0/70 p-3">
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-text-primary">
              Hazard Classifier vs Rule Baseline
            </h3>
            <Badge variant="status" tone="warn">
              Synthetic data
            </Badge>
          </div>

          {!hazard_model.available ? (
            <p className="text-body text-text-muted">
              Hazard model metrics file not found. Run{" "}
              <code className="text-accent">make train-ml</code>.
            </p>
          ) : (
            <div className="space-y-2.5">
              <div className="grid grid-cols-2 gap-2 sm:hidden">
                {hazardRows.map((row) => (
                  <div
                    key={row.metric}
                    className="rounded-control border border-border-subtle bg-surface-2/70 p-2 font-mono text-label"
                  >
                    <div className="text-text-muted">{row.metric}</div>
                    <div className="mt-0.5 text-accent">RF: {row.rf}</div>
                    <div className="text-text-secondary">Rule: {row.rule}</div>
                  </div>
                ))}
              </div>

              <div className="hidden sm:block overflow-x-auto">
                <table className="w-full text-left font-mono text-body">
                  <thead>
                    <tr className="border-b border-border-subtle text-label text-text-muted">
                      <th className="py-1.5 pr-2">Metric</th>
                      <th className="py-1.5 pr-2 text-right">RandomForest</th>
                      <th className="py-1.5 text-right">Rule Baseline</th>
                    </tr>
                  </thead>
                  <tbody className="text-text-primary">
                    {hazardRows.map((row) => (
                      <tr key={row.metric} className="border-b border-border-subtle/60">
                        <td className="py-1.5 pr-2">{row.metric}</td>
                        <td className="py-1.5 pr-2 text-right text-accent">
                          {row.rf}
                        </td>
                        <td className="py-1.5 text-right">{row.rule}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="rounded-control border border-level-moderate/40 bg-level-moderate-bg/60 px-2.5 py-1.5 text-label text-level-moderate-fg">
                {hazard_model.caveat ??
                  "Measured against synthetic labels, not real incidents."}{" "}
                (n_train={hazard_model.n_train}, n_test={hazard_model.n_test})
              </div>
            </div>
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
        <LatencyCard
          title="Risk scoring latency"
          stats={runtime.risk_scoring_ms}
        />
        <LatencyCard
          title="Alert insertion latency"
          stats={runtime.alert_latency_ms}
        />
        <LatencyCard
          title="Vision inference latency"
          stats={runtime.vision_inference_ms}
        />
      </div>

      <div className="rounded-panel border border-border-subtle bg-surface-0/70 p-3 text-body">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="text-xs font-semibold uppercase tracking-wider text-text-primary">
            Vision Model Card Metrics
          </div>
          <div className="font-mono text-label text-text-secondary">
            {vision_model.repo_id ?? "No model loaded"} ({vision_model.state})
          </div>
        </div>
        <div className="mt-1.5 font-mono text-label text-text-muted">
          {vision_model.reported_metrics
            ? JSON.stringify(vision_model.reported_metrics)
            : "Not reported by the model card"}
        </div>
      </div>

      <div className="rounded-panel border border-border-subtle bg-surface-0/70 p-3 text-body">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="text-xs font-semibold uppercase tracking-wider text-text-primary">
            Vision Sample Evaluation
          </div>
          <Badge variant="status" tone={vision_eval ? "warn" : "info"}>
            {vision_eval
              ? `Count-based proxy on ${vision_eval.n_images} hand-verified images, not mAP`
              : "Not measured"}
          </Badge>
        </div>
        {vision_eval && (
          <div className="mt-2 font-mono text-label text-text-secondary">
            {vision_eval.note} (metrics rows: {vision_eval.metrics.length})
          </div>
        )}
      </div>
    </Panel>
  );
}
