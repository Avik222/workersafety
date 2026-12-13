import {
  Activity,
  Battery,
  CheckCircle2,
  HardHat,
  MapPin,
  ShieldAlert,
  Shirt,
  Wifi,
  WifiOff,
} from "lucide-react";

import type { PublicConfig, Worker } from "../../api/types";
import { Badge, Button, Panel } from "../../ui";
import type { MobileConnectionStatus } from "../api/useMobileSocket";
import { PpeCheckCard } from "../components/PpeCheckCard";
import type { MotionSensorStatus } from "../motion/sensors";
import type { OfflineQueueSnapshot } from "../queue";
import { SiteMiniMap } from "./SiteMiniMap";

interface HomeScreenProps {
  config: PublicConfig;
  token: string;
  workerName: string;
  worker: Worker | null;
  connectionStatus: MobileConnectionStatus;
  queue: OfflineQueueSnapshot;
  batteryPct: number | null;
  sensorStatus: MotionSensorStatus;
  onEnableSensors: () => void;
  onSelfReportPpe: (helmetOn: boolean, vestOn: boolean) => void;
  onScanCompleted: (passed: boolean) => void;
  onTapMap: (x: number, z: number) => void;
}

export function HomeScreen({
  config,
  token,
  workerName,
  worker,
  connectionStatus,
  queue,
  batteryPct,
  sensorStatus,
  onEnableSensors,
  onSelfReportPpe,
  onScanCompleted,
  onTapMap,
}: HomeScreenProps) {
  const batteryLow =
    batteryPct !== null && batteryPct <= config.mobile.battery.low_pct;
  const zoneName = worker?.zone_id
    ? config.site.zones.find((z) => z.id === worker.zone_id)?.name ?? worker.zone_id
    : "Outside danger zones";

  const level = worker?.risk.level ?? "LOW";
  const score = worker?.risk.score ?? 0;

  return (
    <div className="space-y-3">
      <Panel>
        <div className="flex items-start justify-between gap-2">
          <div>
            <div className="text-xs text-text-muted">Paired Worker</div>
            <div className="text-base font-semibold text-text-primary">
              {worker?.name ?? workerName}
            </div>
          </div>
          <div className="flex flex-col items-end gap-1">
            <Badge variant="level" level={level}>
              {level} · {score}
            </Badge>
            <span className="inline-flex items-center gap-1 text-[11px] font-mono text-text-secondary">
              {connectionStatus === "live" ? (
                <Wifi className="h-3 w-3 text-emerald-400" />
              ) : (
                <WifiOff className="h-3 w-3 text-amber-400" />
              )}
              <span>
                {connectionStatus}
                {queue.length > 0 ? ` (${queue.length} queued)` : ""}
              </span>
            </span>
          </div>
        </div>

        <div className="mt-3 flex items-center gap-2 rounded-control border border-border-subtle bg-surface-2 px-3 py-2 text-xs">
          <MapPin className="h-4 w-4 shrink-0 text-accent" />
          <span className={worker?.zone_id ? "font-medium text-amber-300" : "text-text-secondary"}>
            {zoneName}
          </span>
        </div>

        <div className="mt-2 grid grid-cols-3 gap-2 text-xs">
          <div className="flex items-center gap-1.5 rounded-control border border-border-subtle bg-surface-2 px-2.5 py-2">
            <HardHat className="h-4 w-4 text-accent" />
            <span>{worker?.sensors.helmet_on ? "Helmet on" : "No helmet"}</span>
          </div>
          <div className="flex items-center gap-1.5 rounded-control border border-border-subtle bg-surface-2 px-2.5 py-2">
            <Shirt className="h-4 w-4 text-accent" />
            <span>{worker?.sensors.vest_on ? "Vest on" : "No vest"}</span>
          </div>
          <div className="flex items-center gap-1.5 rounded-control border border-border-subtle bg-surface-2 px-2.5 py-2">
            <Battery className={`h-4 w-4 ${batteryLow ? "text-amber-400" : "text-accent"}`} />
            <span>{batteryPct !== null ? `${batteryPct}%` : "n/a"}</span>
          </div>
        </div>

        <div className="mt-2 flex items-center justify-between gap-2 rounded-control border border-border-subtle bg-surface-2 px-3 py-2 text-xs">
          <span className="inline-flex items-center gap-1.5 text-text-secondary">
            <Activity
              className={`h-4 w-4 ${
                sensorStatus === "active" ? "text-emerald-400" : "text-amber-400"
              }`}
            />
            <span>
              {sensorStatus === "active"
                ? "Fall detection active"
                : `Fall sensor: ${sensorStatus.replace("_", " ")}`}
            </span>
          </span>
          {sensorStatus === "needs_permission" && (
            <Button variant="primary" size="sm" onClick={onEnableSensors}>
              Enable sensors
            </Button>
          )}
        </div>
      </Panel>

      <PpeCheckCard
        config={config}
        token={token}
        onSelfReport={onSelfReportPpe}
        onScanCompleted={onScanCompleted}
      />

      <Panel>
        <div className="mb-2 flex items-center justify-between text-xs">
          <span className="font-semibold text-text-primary">Simulated site sensors</span>
          <span className="text-[11px] text-text-muted">Live telemetry</span>
        </div>
        <div className="grid grid-cols-3 gap-2 text-center font-mono text-xs">
          <div className="rounded-control border border-border-subtle bg-surface-2 p-2">
            <div className="text-[11px] text-text-muted">Gas</div>
            <div className="font-semibold text-text-primary">
              {worker ? worker.sensors.gas_ppm.toFixed(1) : "--"} ppm
            </div>
          </div>
          <div className="rounded-control border border-border-subtle bg-surface-2 p-2">
            <div className="text-[11px] text-text-muted">Heat</div>
            <div className="font-semibold text-text-primary">
              {worker ? worker.sensors.heat_c.toFixed(1) : "--"} °C
            </div>
          </div>
          <div className="rounded-control border border-border-subtle bg-surface-2 p-2">
            <div className="text-[11px] text-text-muted">Heart</div>
            <div className="font-semibold text-text-primary">
              {worker ? Math.round(worker.sensors.heart_rate_bpm) : "--"} bpm
            </div>
          </div>
        </div>
      </Panel>

      <Panel>
        <SiteMiniMap
          config={config}
          currentWorker={worker}
          onTapPosition={onTapMap}
        />
      </Panel>

      {queue.warning && (
        <div className="flex items-center gap-2 rounded-control border border-amber-500/40 bg-amber-950/40 px-3 py-2 text-xs text-amber-200">
          <ShieldAlert className="h-4 w-4 shrink-0" />
          <span>{queue.warning}</span>
        </div>
      )}

      {queue.lastError && (
        <div className="flex items-center gap-2 rounded-control border border-red-500/40 bg-red-950/40 px-3 py-2 text-xs text-red-200">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          <span>{queue.lastError}</span>
        </div>
      )}
    </div>
  );
}
