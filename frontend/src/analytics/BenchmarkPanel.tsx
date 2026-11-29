import { RefreshCw } from "lucide-react";

import type { Benchmarks, LatencyPercentileStats } from "../api/types";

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
    <div className="rounded-lg border border-slate-800 bg-slate-950/70 p-3 font-mono text-xs">
      <div className="text-[11px] text-slate-400">{title}</div>
      <div className="mt-1.5 flex items-baseline justify-between">
        <span className="text-slate-300">
          p50:{" "}
          <strong className="text-cyan-300">
            {stats.p50 !== null ? `${stats.p50} ms` : "--"}
          </strong>
        </span>
        <span className="text-slate-300">
          p95:{" "}
          <strong className="text-amber-300">
            {stats.p95 !== null ? `${stats.p95} ms` : "--"}
          </strong>
        </span>
      </div>
      <div className="mt-1 text-[10px] text-slate-500">n = {stats.n}</div>
    </div>
  );
}

export function BenchmarkPanel({
  benchmarks,
  refreshing,
  onRefresh,
}: BenchmarkPanelProps) {
  if (!benchmarks) {
    return (
      <section className="rounded-xl border border-slate-800 bg-slate-900/80 p-4 text-xs text-slate-400">
        Loading benchmarks...
      </section>
    );
  }

  const { literature, hazard_model, runtime, vision_model } = benchmarks;

  return (
    <section className="space-y-4 rounded-xl border border-slate-800 bg-slate-900/80 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-sm font-bold uppercase tracking-wider text-slate-100">
          Benchmarks &amp; Honest Metrics
        </h2>
        <button
          type="button"
          onClick={onRefresh}
          disabled={refreshing}
          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800 px-3 py-1 text-xs text-slate-200 hover:border-cyan-500/60 disabled:opacity-50"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? "animate-spin" : ""}`} />
          <span>Refresh benchmarks</span>
        </button>
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-3">
          <div className="mb-2 flex items-center justify-between gap-2">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-200">
              Literature Benchmarks (Cited)
            </h3>
            <span className="text-[10px] font-mono text-amber-300">
              Published on external datasets, not measured here
            </span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-800 font-mono text-[11px] text-slate-400">
                  <th className="py-1 pr-2">Ref</th>
                  <th className="py-1 pr-2">Method</th>
                  <th className="py-1 pr-2">Metric</th>
                  <th className="py-1 text-right">Value</th>
                </tr>
              </thead>
              <tbody>
                {literature.map((row) => (
                  <tr key={row.ref} className="border-b border-slate-800/60 text-slate-200">
                    <td className="py-1.5 pr-2 font-mono text-cyan-300">{row.ref}</td>
                    <td className="py-1.5 pr-2">
                      <div>{row.name}</div>
                      <div className="text-[10px] text-slate-400">{row.note}</div>
                    </td>
                    <td className="py-1.5 pr-2 font-mono">{row.metric}</td>
                    <td className="py-1.5 text-right font-mono font-semibold text-emerald-300">
                      {row.value}
                      {row.unit}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-3">
          <div className="mb-2 flex items-center justify-between gap-2">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-200">
              Hazard Classifier vs Rule Baseline
            </h3>
            <span className="rounded border border-amber-400/50 bg-amber-950/60 px-2 py-0.5 text-[10px] font-mono font-semibold text-amber-200">
              Synthetic data
            </span>
          </div>

          {!hazard_model.available ? (
            <p className="text-xs text-slate-400">
              Hazard model metrics file not found. Run <code className="text-cyan-300">make train-ml</code>.
            </p>
          ) : (
            <div className="space-y-2">
              <div className="overflow-x-auto">
                <table className="w-full text-left font-mono text-xs">
                  <thead>
                    <tr className="border-b border-slate-800 text-[11px] text-slate-400">
                      <th className="py-1 pr-2">Metric</th>
                      <th className="py-1 pr-2 text-right">RandomForest</th>
                      <th className="py-1 text-right">Rule Baseline</th>
                    </tr>
                  </thead>
                  <tbody className="text-slate-200">
                    <tr className="border-b border-slate-800/60">
                      <td className="py-1 pr-2">Precision</td>
                      <td className="py-1 pr-2 text-right text-cyan-300">
                        {formatPct(hazard_model.precision)}
                      </td>
                      <td className="py-1 text-right">
                        {formatPct(hazard_model.rule_baseline?.precision)}
                      </td>
                    </tr>
                    <tr className="border-b border-slate-800/60">
                      <td className="py-1 pr-2">Recall</td>
                      <td className="py-1 pr-2 text-right text-cyan-300">
                        {formatPct(hazard_model.recall)}
                      </td>
                      <td className="py-1 text-right">
                        {formatPct(hazard_model.rule_baseline?.recall)}
                      </td>
                    </tr>
                    <tr className="border-b border-slate-800/60">
                      <td className="py-1 pr-2">F1 Score</td>
                      <td className="py-1 pr-2 text-right text-cyan-300">
                        {formatPct(hazard_model.f1)}
                      </td>
                      <td className="py-1 text-right">
                        {formatPct(hazard_model.rule_baseline?.f1)}
                      </td>
                    </tr>
                    <tr>
                      <td className="py-1 pr-2">False Alarm Rate</td>
                      <td className="py-1 pr-2 text-right text-cyan-300">
                        {formatPct(hazard_model.false_alarm_rate)}
                      </td>
                      <td className="py-1 text-right">
                        {formatPct(hazard_model.rule_baseline?.false_alarm_rate)}
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>
              <div className="rounded border border-amber-500/30 bg-amber-950/30 px-2.5 py-1.5 text-[11px] text-amber-200">
                {hazard_model.caveat ?? "Measured against synthetic labels, not real incidents."} (n_train={hazard_model.n_train}, n_test={hazard_model.n_test})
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

      <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-3 text-xs">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="font-semibold uppercase tracking-wider text-slate-200">
            Vision Model Card Metrics
          </div>
          <div className="font-mono text-slate-300">
            {vision_model.repo_id ?? "No model loaded"} ({vision_model.state})
          </div>
        </div>
        <div className="mt-1.5 font-mono text-slate-400">
          {vision_model.reported_metrics
            ? JSON.stringify(vision_model.reported_metrics)
            : "Not reported by the model card"}
        </div>
      </div>
    </section>
  );
}
