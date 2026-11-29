import { useEffect, useMemo, useRef, useState } from "react";
import { PanelLeft, PanelRight, Radio } from "lucide-react";

import {
  acknowledgeIncident,
  clearIncidents,
  listIncidents,
  moveWorker,
} from "../api/client";
import { usePublicConfig, useSiteStream, type StreamStatus } from "../api/stream";
import type { Incident } from "../api/types";
import { createBuzzer } from "../lib/buzzer";
import {
  mergeIncidentBatch,
  mergeIncidentList,
  selectAlertBannerIncident,
  shouldTriggerAlert,
} from "../lib/incidents";
import { MINI_CHART_BARS, pushPeakHistory } from "../lib/meter";
import { AlertBanner } from "../panels/AlertBanner";
import { EnvironmentPanel } from "../panels/EnvironmentPanel";
import { Hud } from "../panels/Hud";
import { IncidentFeed } from "../panels/IncidentFeed";
import { MqttConsole } from "../panels/MqttConsole";
import { ScenarioBar } from "../panels/ScenarioBar";
import { WorkerPanel } from "../panels/WorkerPanel";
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
  const { status, siteState, latestMqtt, latestIncident } = useSiteStream(config);
  const [selectedWorkerId, setSelectedWorkerId] = useState<string | null>(null);
  const [incidents, setIncidents] = useState<Incident[]>([]);
  const [dismissedAlertIds, setDismissedAlertIds] = useState<Set<number>>(
    () => new Set()
  );
  const [peakHistory, setPeakHistory] = useState<number[]>([]);
  const [mobileSection, setMobileSection] = useState<"controls" | "telemetry" | null>(
    null
  );

  const buzzerRef = useRef(createBuzzer());
  const [muted, setMuted] = useState<boolean>(() => buzzerRef.current.isMuted());
  const seenAlertIdsRef = useRef<Set<number>>(new Set());
  const lastTickRef = useRef<number | null>(null);

  useEffect(() => {
    const armOnce = () => {
      buzzerRef.current.arm();
      window.removeEventListener("pointerdown", armOnce);
      window.removeEventListener("keydown", armOnce);
    };
    window.addEventListener("pointerdown", armOnce);
    window.addEventListener("keydown", armOnce);
    return () => {
      window.removeEventListener("pointerdown", armOnce);
      window.removeEventListener("keydown", armOnce);
    };
  }, []);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setSelectedWorkerId(null);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  useEffect(() => {
    if (!config) return;
    let cancelled = false;
    listIncidents({ limit: config.simulation.mqtt_log_size })
      .then((res) => {
        if (!cancelled) {
          for (const item of res.items) {
            seenAlertIdsRef.current.add(item.id);
          }
          setIncidents((prev) =>
            mergeIncidentBatch(prev, res.items, config.simulation.mqtt_log_size)
          );
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [config]);

  useEffect(() => {
    if (!config || !latestIncident) return;
    const inc = latestIncident.incident;
    setIncidents((prev) =>
      mergeIncidentList(prev, inc, config.simulation.mqtt_log_size)
    );
    if (
      !seenAlertIdsRef.current.has(inc.id) &&
      shouldTriggerAlert(inc, config.alerts.log_levels)
    ) {
      seenAlertIdsRef.current.add(inc.id);
      buzzerRef.current.playAlert(inc.severity, config.alerts.log_levels);
    }
  }, [config, latestIncident]);

  useEffect(() => {
    if (!config || !siteState) return;
    if (lastTickRef.current === siteState.tick) return;
    lastTickRef.current = siteState.tick;
    const maxBars = Math.min(MINI_CHART_BARS, config.simulation.history_ticks);
    setPeakHistory((prev) =>
      pushPeakHistory(prev, siteState.site.peak_worker_score, maxBars)
    );
  }, [config, siteState]);

  const selectedWorker = useMemo(() => {
    if (!siteState || !selectedWorkerId) return null;
    return siteState.workers.find((w) => w.id === selectedWorkerId) ?? null;
  }, [siteState, selectedWorkerId]);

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
  const bannerIncident = selectAlertBannerIncident(
    incidents,
    config.alerts.log_levels,
    dismissedAlertIds
  );

  const handleGroundWalk = (workerId: string, x: number, z: number) => {
    void moveWorker(workerId, { x, z, mode: "walk" }).catch(() => {});
  };

  const handleWorkerDragTeleport = (workerId: string, x: number, z: number) => {
    void moveWorker(workerId, { x, z, mode: "teleport" }).catch(() => {});
  };

  const handleAcknowledge = async (id: number) => {
    try {
      const updated = await acknowledgeIncident(id);
      setIncidents((prev) =>
        mergeIncidentList(prev, updated, config.simulation.mqtt_log_size)
      );
    } catch {
      return;
    }
  };

  const handleClearAllIncidents = async () => {
    try {
      await clearIncidents();
      setIncidents([]);
      setDismissedAlertIds(new Set());
    } catch {
      return;
    }
  };

  const handleToggleMute = () => {
    buzzerRef.current.arm();
    const nextMuted = !muted;
    buzzerRef.current.setMuted(nextMuted);
    setMuted(nextMuted);
  };

  const handleDismissBanner = (id: number) => {
    setDismissedAlertIds((prev) => {
      const next = new Set(prev);
      next.add(id);
      return next;
    });
  };

  return (
    <div className="flex flex-col gap-3">
      <AlertBanner
        incident={bannerIncident}
        muted={muted}
        onToggleMute={handleToggleMute}
        onAcknowledge={(id) => void handleAcknowledge(id)}
        onDismiss={handleDismissBanner}
      />

      <div className="flex items-center justify-between gap-2 lg:hidden">
        <button
          type="button"
          onClick={() =>
            setMobileSection((prev) => (prev === "controls" ? null : "controls"))
          }
          className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium ${
            mobileSection === "controls"
              ? "border-cyan-400 bg-cyan-500/20 text-cyan-100"
              : "border-slate-700 bg-slate-900 text-slate-200"
          }`}
        >
          <PanelLeft className="h-3.5 w-3.5" />
          <span>Controls</span>
        </button>

        <button
          type="button"
          onClick={() =>
            setMobileSection((prev) => (prev === "telemetry" ? null : "telemetry"))
          }
          className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium ${
            mobileSection === "telemetry"
              ? "border-cyan-400 bg-cyan-500/20 text-cyan-100"
              : "border-slate-700 bg-slate-900 text-slate-200"
          }`}
        >
          <PanelRight className="h-3.5 w-3.5" />
          <span>MQTT &amp; Incidents</span>
        </button>
      </div>

      <div className="grid grid-cols-1 gap-3 lg:grid-cols-[300px_minmax(0,1fr)_340px]">
        <aside
          className={`space-y-3 ${
            mobileSection === "controls" ? "block" : "hidden lg:block"
          }`}
        >
          <ScenarioBar
            scenarios={config.scenarios}
            activeScenario={siteState.scenario}
          />
          <EnvironmentPanel
            config={config}
            environment={siteState.environment}
          />
          <WorkerPanel config={config} worker={selectedWorker} />
        </aside>

        <div className="relative h-[620px] lg:h-[calc(100vh-148px)] lg:min-h-[600px] w-full overflow-hidden rounded-xl border border-cyan-500/30 bg-slate-950">
          <SiteScene
            config={config}
            siteState={siteState}
            selectedWorkerId={selectedWorkerId}
            onSelectWorker={setSelectedWorkerId}
            onGroundWalk={handleGroundWalk}
            onWorkerDragTeleport={handleWorkerDragTeleport}
          />

          <div className="absolute top-3 left-3">
            <Hud config={config} siteState={siteState} peakHistory={peakHistory} />
          </div>

          <div className="pointer-events-none absolute top-3 right-3 flex items-center gap-2">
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

        <aside
          className={`space-y-3 ${
            mobileSection === "telemetry" ? "block" : "hidden lg:block"
          }`}
        >
          <MqttConsole
            latestMqtt={latestMqtt}
            maxLogSize={config.simulation.mqtt_log_size}
          />
          <IncidentFeed
            incidents={incidents}
            onAcknowledge={handleAcknowledge}
            onClearAll={handleClearAllIncidents}
          />
        </aside>
      </div>
    </div>
  );
}
