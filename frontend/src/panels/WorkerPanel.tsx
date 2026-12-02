import { useEffect, useState } from "react";
import { AlertTriangle, HardHat, HeartPulse, MapPin, ShieldAlert, User } from "lucide-react";

import { sendWorkerEvent, setWorkerSensors } from "../api/client";
import type { ComponentName, PublicConfig, Worker } from "../api/types";
import { useDebouncedCallback } from "../lib/debounce";
import { Badge, Button, CollapsiblePanel, EmptyState, Field, Slider, Toggle } from "../ui";

interface WorkerPanelProps {
  config: PublicConfig;
  worker: Worker | null;
  collapsible?: boolean;
  defaultOpen?: boolean;
}

const COMPONENT_META: Array<{ key: ComponentName; label: string; colorClass: string }> = [
  { key: "gas", label: "Gas", colorClass: "bg-purple-400" },
  { key: "heat", label: "Heat", colorClass: "bg-amber-400" },
  { key: "noise", label: "Noise", colorClass: "bg-sky-400" },
  { key: "heart_rate", label: "HR", colorClass: "bg-rose-400" },
  { key: "zone_breach", label: "Zone", colorClass: "bg-orange-400" },
  { key: "ppe", label: "PPE", colorClass: "bg-red-400" },
];

export function WorkerPanel({
  config,
  worker,
  collapsible = false,
  defaultOpen = true,
}: WorkerPanelProps) {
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
      <CollapsiblePanel
        title="Worker inspector"
        icon={<User className="h-3.5 w-3.5 text-accent" />}
        collapsible={collapsible}
        defaultOpen={defaultOpen}
      >
        <EmptyState
          icon={<User className="h-5 w-5" />}
          title="No worker selected"
          description="Click a worker in the 3D scene to inspect simulated wearable telemetry, toggle PPE, or trigger Fall/SOS events."
        />
      </CollapsiblePanel>
    );
  }

  const zoneName =
    config.site.zones.find((z) => z.id === worker.zone_id)?.name ?? "Open site";
  const hrRange = config.sensor_ranges.heart_rate_bpm;
  const totalWeight = Object.values(config.risk.weights).reduce((acc, w) => acc + w, 0) || 100;

  return (
    <CollapsiblePanel
      title={worker.name}
      icon={<User className="h-3.5 w-3.5 text-accent" />}
      collapsible={collapsible}
      defaultOpen={defaultOpen}
      actions={
        <Badge variant="level" level={worker.risk.level}>
          {worker.risk.score} ({worker.risk.level})
        </Badge>
      }
    >
      <div className="space-y-3">
        <div className="flex flex-wrap items-center gap-2 text-label font-mono text-text-muted">
          <span className="inline-flex items-center gap-1">
            <MapPin className="h-3 w-3" />
            ({worker.position.x.toFixed(1)}, {worker.position.z.toFixed(1)})
          </span>
          <span className="text-text-secondary">{zoneName}</span>
        </div>

        <Field
          label="Heart Rate (simulated)"
          htmlFor={`hr-slider-${worker.id}`}
          valueText={`${localHr} ${hrRange.unit}`}
        >
          <Slider
            id={`hr-slider-${worker.id}`}
            aria-label="Heart Rate"
            accentClass="accent-rose-400"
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
          />
          <div className="flex items-center gap-1 text-label text-text-muted">
            <HeartPulse className="h-3 w-3 text-rose-400" />
            <span>
              {hrRange.min}–{hrRange.max} {hrRange.unit}
            </span>
          </div>
        </Field>

        <div className="grid grid-cols-2 gap-1.5">
          <Toggle
            pressed={worker.sensors.helmet_on}
            activeTone="ok"
            onToggle={() =>
              void setWorkerSensors(worker.id, {
                helmet_on: !worker.sensors.helmet_on,
              }).catch(() => {})
            }
          >
            <HardHat className="h-3.5 w-3.5" />
            <span>{worker.sensors.helmet_on ? "Helmet: ON" : "Helmet: OFF"}</span>
          </Toggle>

          <Toggle
            pressed={worker.sensors.vest_on}
            activeTone="ok"
            onToggle={() =>
              void setWorkerSensors(worker.id, {
                vest_on: !worker.sensors.vest_on,
              }).catch(() => {})
            }
          >
            <span>{worker.sensors.vest_on ? "Vest: ON" : "Vest: OFF"}</span>
          </Toggle>
        </div>

        <div className="grid grid-cols-2 gap-1.5">
          <Button
            variant={worker.sensors.fall_detected ? "danger" : "secondary"}
            onClick={() =>
              void sendWorkerEvent(worker.id, {
                type: "fall",
                active: !worker.sensors.fall_detected,
              }).catch(() => {})
            }
          >
            <AlertTriangle className="h-3.5 w-3.5" />
            <span>{worker.sensors.fall_detected ? "Clear Fall" : "Trigger Fall"}</span>
          </Button>

          <Button
            variant={worker.sensors.sos_pressed ? "danger" : "secondary"}
            className={worker.sensors.sos_pressed ? "animate-pulse" : ""}
            onClick={() =>
              void sendWorkerEvent(worker.id, {
                type: "sos",
                active: !worker.sensors.sos_pressed,
              }).catch(() => {})
            }
          >
            <ShieldAlert className="h-3.5 w-3.5" />
            <span>{worker.sensors.sos_pressed ? "Clear SOS" : "Trigger SOS"}</span>
          </Button>
        </div>

        <div className="grid grid-cols-2 gap-1.5 rounded-control border border-border-subtle bg-surface-0/70 p-2 text-label font-mono text-text-secondary">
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
          <div className="flex items-center justify-between gap-2 rounded-control border border-border-subtle bg-surface-2/60 px-2.5 py-1.5 text-label">
            <span className="text-text-secondary">
              ML hazard probability (simulated training data)
            </span>
            <span className="font-mono font-semibold text-accent">
              {(worker.risk.ml_probability * 100).toFixed(1)}%
            </span>
          </div>
        )}

        <div className="space-y-1">
          <div className="flex items-center justify-between text-label text-text-muted">
            <span>Risk components (weighted)</span>
            <span className="font-mono">{worker.risk.score} / 100</span>
          </div>
          <div className="flex h-2.5 w-full overflow-hidden rounded-full bg-surface-0">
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
          <div className="flex flex-wrap gap-x-2.5 gap-y-1 text-label font-mono text-text-muted">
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
      </div>
    </CollapsiblePanel>
  );
}
