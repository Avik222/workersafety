import { useEffect, useState } from "react";
import { AlertTriangle, HardHat, HeartPulse, MapPin, ShieldAlert, User } from "lucide-react";

import { sendWorkerEvent, setWorkerSensors } from "../api/client";
import type { ComponentName, PublicConfig, Worker } from "../api/types";
import { useDebouncedCallback } from "../lib/debounce";
import { LEVEL_STYLES } from "../lib/levels";

interface WorkerPanelProps {
  config: PublicConfig;
  worker: Worker | null;
}

const COMPONENT_META: Array<{ key: ComponentName; label: string; colorClass: string }> = [
  { key: "gas", label: "Gas", colorClass: "bg-purple-400" },
  { key: "heat", label: "Heat", colorClass: "bg-amber-400" },
  { key: "noise", label: "Noise", colorClass: "bg-sky-400" },
  { key: "heart_rate", label: "HR", colorClass: "bg-rose-400" },
  { key: "zone_breach", label: "Zone", colorClass: "bg-orange-400" },
  { key: "ppe", label: "PPE", colorClass: "bg-red-400" },
];

export function WorkerPanel({ config, worker }: WorkerPanelProps) {
  const [draggingHr, setDraggingHr] = useState(false);
  const [localHr, setLocalHr] = useState<number>(
    worker?.sensors.heart_rate_bpm ?? config.sensor_ranges.heart_rate_bpm.min
  );

  const { schedule: scheduleHr } = useDebouncedCallback((workerId: string, hr: number) => {
    void setWorkerSensors(workerId, { heart_rate_bpm: hr }).catch(() => {});
  }, 150);

  useEffect(() => {
    if (!draggingHr && worker) {
      setLocalHr(worker.sensors.heart_rate_bpm);
    }
  }, [worker, draggingHr]);

  if (!worker) {
    return (
      <section className="rounded-xl border border-slate-800 bg-slate-900/80 p-3">
        <div className="flex items-center gap-1.5 text-slate-300">
          <User className="h-3.5 w-3.5 text-cyan-400" />
          <h2 className="text-xs font-semibold uppercase tracking-wider">Worker inspector</h2>
        </div>
        <p className="mt-2 text-xs text-slate-400">
          Click a worker in the 3D scene to inspect simulated wearable telemetry, toggle PPE, or trigger Fall/SOS events.
        </p>
      </section>
    );
  }

  const levelStyle = LEVEL_STYLES[worker.risk.level];
  const zoneName =
    config.site.zones.find((z) => z.id === worker.zone_id)?.name ?? "Open site";
  const hrRange = config.sensor_ranges.heart_rate_bpm;
  const totalWeight = Object.values(config.risk.weights).reduce((acc, w) => acc + w, 0) || 100;

  return (
    <section className="rounded-xl border border-slate-800 bg-slate-900/80 p-3 space-y-3">
      <div className="flex items-start justify-between gap-2">
        <div>
          <div className="flex items-center gap-1.5">
            <User className="h-3.5 w-3.5 text-cyan-400" />
            <h2 className="text-sm font-semibold text-white">{worker.name}</h2>
          </div>
          <div className="mt-0.5 flex items-center gap-2 text-[11px] font-mono text-slate-400">
            <span className="inline-flex items-center gap-1">
              <MapPin className="h-3 w-3" />
              ({worker.position.x.toFixed(1)}, {worker.position.z.toFixed(1)})
            </span>
            <span className="truncate text-slate-300">{zoneName}</span>
          </div>
        </div>
        <span
          className={`shrink-0 rounded border px-2 py-0.5 text-xs font-mono font-semibold ${levelStyle.bgClass} ${levelStyle.borderClass} ${levelStyle.textClass}`}
        >
          {worker.risk.score} ({worker.risk.level})
        </span>
      </div>

      <div className="space-y-1">
        <div className="flex items-center justify-between text-xs">
          <span className="inline-flex items-center gap-1 text-slate-300">
            <HeartPulse className="h-3.5 w-3.5 text-rose-400" />
            Heart Rate (simulated)
          </span>
          <span className="font-mono text-cyan-300">
            {localHr} {hrRange.unit}
          </span>
        </div>
        <input
          type="range"
          aria-label="Heart Rate"
          min={hrRange.min}
          max={hrRange.max}
          step={hrRange.step}
          value={localHr}
          onPointerDown={() => setDraggingHr(true)}
          onPointerUp={() => setDraggingHr(false)}
          onBlur={() => setDraggingHr(false)}
          onChange={(e) => {
            const next = Number(e.target.value);
            setLocalHr(next);
            scheduleHr(worker.id, next);
          }}
          className="h-1.5 w-full cursor-pointer accent-rose-400"
        />
      </div>

      <div className="grid grid-cols-2 gap-1.5">
        <button
          type="button"
          onClick={() =>
            void setWorkerSensors(worker.id, {
              helmet_on: !worker.sensors.helmet_on,
            }).catch(() => {})
          }
          className={`inline-flex items-center justify-center gap-1.5 rounded-lg border px-2 py-1.5 text-xs font-medium ${
            worker.sensors.helmet_on
              ? "border-emerald-500/50 bg-emerald-950/60 text-emerald-200"
              : "border-red-500/60 bg-red-950/70 text-red-200"
          }`}
        >
          <HardHat className="h-3.5 w-3.5" />
          <span>{worker.sensors.helmet_on ? "Helmet: ON" : "Helmet: OFF"}</span>
        </button>

        <button
          type="button"
          onClick={() =>
            void setWorkerSensors(worker.id, {
              vest_on: !worker.sensors.vest_on,
            }).catch(() => {})
          }
          className={`inline-flex items-center justify-center gap-1.5 rounded-lg border px-2 py-1.5 text-xs font-medium ${
            worker.sensors.vest_on
              ? "border-emerald-500/50 bg-emerald-950/60 text-emerald-200"
              : "border-red-500/60 bg-red-950/70 text-red-200"
          }`}
        >
          <span>{worker.sensors.vest_on ? "Vest: ON" : "Vest: OFF"}</span>
        </button>
      </div>

      <div className="grid grid-cols-2 gap-1.5">
        <button
          type="button"
          onClick={() =>
            void sendWorkerEvent(worker.id, {
              type: "fall",
              active: !worker.sensors.fall_detected,
            }).catch(() => {})
          }
          className={`inline-flex items-center justify-center gap-1 rounded-lg border px-2 py-1.5 text-xs font-semibold ${
            worker.sensors.fall_detected
              ? "border-red-400 bg-red-600/80 text-white"
              : "border-slate-700 bg-slate-800 text-slate-200 hover:border-amber-400/60"
          }`}
        >
          <AlertTriangle className="h-3.5 w-3.5" />
          <span>{worker.sensors.fall_detected ? "Clear Fall" : "Trigger Fall"}</span>
        </button>

        <button
          type="button"
          onClick={() =>
            void sendWorkerEvent(worker.id, {
              type: "sos",
              active: !worker.sensors.sos_pressed,
            }).catch(() => {})
          }
          className={`inline-flex items-center justify-center gap-1 rounded-lg border px-2 py-1.5 text-xs font-semibold ${
            worker.sensors.sos_pressed
              ? "border-rose-300 bg-rose-600 text-white animate-pulse"
              : "border-slate-700 bg-slate-800 text-slate-200 hover:border-rose-400/60"
          }`}
        >
          <ShieldAlert className="h-3.5 w-3.5" />
          <span>{worker.sensors.sos_pressed ? "Clear SOS" : "Trigger SOS"}</span>
        </button>
      </div>

      <div className="grid grid-cols-2 gap-1.5 rounded-lg border border-slate-800 bg-slate-950/70 p-2 text-[11px] font-mono text-slate-300">
        <div>
          Gas: {worker.sensors.gas_ppm.toFixed(1)} {config.sensor_ranges.gas_ppm.unit}
        </div>
        <div>
          Heat: {worker.sensors.heat_c.toFixed(1)} {config.sensor_ranges.heat_c.unit}
        </div>
        <div>
          Noise: {worker.sensors.noise_db.toFixed(1)} {config.sensor_ranges.noise_db.unit}
        </div>
        <div>
          HR: {worker.sensors.heart_rate_bpm} {hrRange.unit}
        </div>
      </div>

      {worker.risk.ml_probability !== null && (
        <div className="flex items-center justify-between rounded-lg border border-slate-800 bg-slate-950/60 px-2.5 py-1.5 text-[11px]">
          <span className="text-slate-300">
            ML hazard probability (simulated training data)
          </span>
          <span className="font-mono font-semibold text-cyan-300">
            {(worker.risk.ml_probability * 100).toFixed(1)}%
          </span>
        </div>
      )}

      <div className="space-y-1">
        <div className="flex items-center justify-between text-[11px] text-slate-400">
          <span>Risk components (weighted)</span>
          <span className="font-mono">{worker.risk.score} / 100</span>
        </div>
        <div className="flex h-2.5 w-full overflow-hidden rounded-full bg-slate-800">
          {COMPONENT_META.map(({ key, label, colorClass }) => {
            const pts = worker.risk.components[key] ?? 0;
            const pct = Math.max(0, Math.min(100, (pts / totalWeight) * 100));
            if (pct <= 0.2) return null;
            return (
              <div
                key={key}
                style={{ width: `${pct}%` }}
                title={`${label}: ${pts.toFixed(1)} / ${config.risk.weights[key]}`}
                className={`${colorClass} h-full`}
              />
            );
          })}
        </div>
        <div className="flex flex-wrap gap-x-2.5 gap-y-1 text-[10px] font-mono text-slate-400">
          {COMPONENT_META.map(({ key, label, colorClass }) => {
            const pts = worker.risk.components[key] ?? 0;
            return (
              <span key={key} className="inline-flex items-center gap-1">
                <span className={`inline-block h-2 w-2 rounded-full ${colorClass}`} />
                {label}:{pts.toFixed(0)}
              </span>
            );
          })}
        </div>
      </div>
    </section>
  );
}
