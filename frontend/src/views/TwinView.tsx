import { useEffect, useState } from "react";
import { Radio } from "lucide-react";

import { moveWorker } from "../api/client";
import { usePublicConfig, useSiteStream, type StreamStatus } from "../api/stream";
import { SiteScene } from "../twin/SiteScene";

const STATUS_BADGE: Record<StreamStatus, { label: string; style: string }> = {
  live: {
    label: "Stream Live",
    style: "border-emerald-500/60 bg-emerald-950/80 text-emerald-300",
  },
  polling: {
    label: "Polling Fallback",
    style: "border-amber-500/60 bg-amber-950/80 text-amber-300",
  },
  connecting: {
    label: "Connecting",
    style: "border-cyan-500/60 bg-cyan-950/80 text-cyan-300",
  },
  offline: {
    label: "Stream Offline",
    style: "border-rose-500/60 bg-rose-950/80 text-rose-300",
  },
};

export function TwinView() {
  const { config, loading, error } = usePublicConfig();
  const { status, siteState } = useSiteStream(config);
  const [selectedWorkerId, setSelectedWorkerId] = useState<string | null>(null);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setSelectedWorkerId(null);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  if (loading) {
    return (
      <div className="flex h-[calc(100vh-88px)] min-h-[540px] items-center justify-center text-sm font-mono text-cyan-300">
        Loading Digital Twin configuration...
      </div>
    );
  }

  if (error || !config) {
    return (
      <div className="flex h-[calc(100vh-88px)] min-h-[540px] items-center justify-center text-sm font-mono text-rose-300">
        Failed to load Digital Twin: {error ?? "Unknown error"}
      </div>
    );
  }

  if (!siteState) {
    return (
      <div className="flex h-[calc(100vh-88px)] min-h-[540px] items-center justify-center text-sm font-mono text-slate-300">
        Waiting for simulated site telemetry...
      </div>
    );
  }

  const badge = STATUS_BADGE[status];

  const handleGroundWalk = (workerId: string, x: number, z: number) => {
    void moveWorker(workerId, { x, z, mode: "walk" }).catch(() => {});
  };

  const handleWorkerDragTeleport = (workerId: string, x: number, z: number) => {
    void moveWorker(workerId, { x, z, mode: "teleport" }).catch(() => {});
  };

  return (
    <div className="relative h-[calc(100vh-88px)] min-h-[540px] w-full overflow-hidden rounded-xl border border-cyan-500/30 bg-slate-950">
      <SiteScene
        config={config}
        siteState={siteState}
        selectedWorkerId={selectedWorkerId}
        onSelectWorker={setSelectedWorkerId}
        onGroundWalk={handleGroundWalk}
        onWorkerDragTeleport={handleWorkerDragTeleport}
      />

      <div className="pointer-events-none absolute top-3 left-3 flex items-center gap-2">
        <div
          className={`flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-mono backdrop-blur-sm ${badge.style}`}
        >
          <Radio className="h-3.5 w-3.5" />
          <span>{badge.label}</span>
        </div>
        <span className="rounded-full border border-slate-700/80 bg-slate-950/80 px-2.5 py-1 text-[11px] font-mono text-slate-300">
          Simulated Site
        </span>
      </div>

      <div className="pointer-events-none absolute bottom-3 left-3 rounded-md border border-slate-700/80 bg-slate-950/80 px-3 py-1.5 text-xs font-mono text-slate-200 backdrop-blur-sm">
        Click a worker, then click the ground to walk. Drag a worker to move
        instantly.
      </div>
    </div>
  );
}
