import { useEffect, useMemo, useRef, useState } from "react";
import { Bell, Play, Radio, Sliders, Terminal, User, X } from "lucide-react";

import {
  acknowledgeIncident,
  clearIncidents,
  listIncidents,
  moveWorker,
} from "../api/client";
import { usePublicConfig, useSiteStream, type StreamStatus } from "../api/stream";
import type { Incident } from "../api/types";
import { useBreakpoint } from "../lib/breakpoints";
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
import { BroadcastPanel } from "../panels/BroadcastPanel";
import { MqttConsole } from "../panels/MqttConsole";
import { PhonesPanel } from "../panels/PhonesPanel";
import { ScenarioBar } from "../panels/ScenarioBar";
import { WorkerPanel } from "../panels/WorkerPanel";
import { SiteScene } from "../twin/SiteScene";
import { Badge, Button, Skeleton } from "../ui";

type MobileSheetTab = "scenarios" | "sensors" | "worker" | "mqtt" | "incidents";

const STATUS_BADGE: Record<
  StreamStatus,
  { label: string; tone: "ok" | "warn" | "info" | "error" }
> = {
  live: { label: "Stream Live", tone: "ok" },
  polling: { label: "Polling Fallback", tone: "warn" },
  connecting: { label: "Connecting", tone: "info" },
  offline: { label: "Stream Offline", tone: "error" },
};

const MOBILE_SHEET_ITEMS: Array<{
  id: MobileSheetTab;
  label: string;
  icon: typeof Play;
}> = [
  { id: "scenarios", label: "Scenarios", icon: Play },
  { id: "sensors", label: "Sensors", icon: Sliders },
  { id: "worker", label: "Worker", icon: User },
  { id: "mqtt", label: "MQTT", icon: Terminal },
  { id: "incidents", label: "Incidents", icon: Bell },
];

export function TwinView() {
  const breakpoint = useBreakpoint();
  const { config, loading, error } = usePublicConfig();
  const { status, siteState, latestMqtt, latestIncident } = useSiteStream(config);
  const [selectedWorkerId, setSelectedWorkerId] = useState<string | null>(null);
  const [incidents, setIncidents] = useState<Incident[]>([]);
  const [dismissedAlertIds, setDismissedAlertIds] = useState<Set<number>>(
    () => new Set()
  );
  const [peakHistory, setPeakHistory] = useState<number[]>([]);
  const [canvasWidth, setCanvasWidth] = useState<number>(960);
  const [mobileSheet, setMobileSheet] = useState<MobileSheetTab | null>(null);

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
        setMobileSheet(null);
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
      <div className="grid grid-cols-1 gap-3 xl:grid-cols-[minmax(250px,22%)_minmax(0,1fr)_minmax(290px,24%)]">
        <Skeleton className="h-64" />
        <Skeleton className="h-[55dvh]" />
        <Skeleton className="h-64" />
      </div>
    );
  }

  if (error || !config) {
    return (
      <div className="flex h-80 items-center justify-center rounded-panel border border-level-critical/40 bg-level-critical-bg p-4 text-body font-mono text-level-critical-fg">
        Failed to load Digital Twin: {error ?? "Unknown error"}
      </div>
    );
  }

  if (!siteState) {
    return (
      <div className="flex h-80 items-center justify-center rounded-panel border border-border-subtle bg-surface-1 p-4 text-body font-mono text-text-secondary">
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

  const canvasBlock = (
    <div className="relative h-[55dvh] sm:h-[60dvh] lg:h-[56dvh] xl:h-full min-h-[300px] w-full overflow-hidden rounded-panel border border-accent/35 bg-surface-0">
      <SiteScene
        config={config}
        siteState={siteState}
        selectedWorkerId={selectedWorkerId}
        onSelectWorker={setSelectedWorkerId}
        onGroundWalk={handleGroundWalk}
        onWorkerDragTeleport={handleWorkerDragTeleport}
        onCanvasWidthChange={setCanvasWidth}
      />

      <div className="pointer-events-none absolute top-3 left-3 z-10">
        <Hud
          config={config}
          siteState={siteState}
          peakHistory={peakHistory}
          canvasWidth={canvasWidth}
        />
      </div>

      <div className="pointer-events-none absolute top-3 right-3 z-10 flex flex-wrap items-center justify-end gap-1.5">
        <Badge variant="status" tone={badge.tone} className="rounded-full px-2.5 py-1">
          <Radio className="h-3.5 w-3.5" />
          <span className="hidden sm:inline">{badge.label}</span>
        </Badge>
        <Badge variant="neutral" className="rounded-full px-2.5 py-1">
          Simulated Site
        </Badge>
      </div>

      <div className="pointer-events-none hidden sm:block absolute bottom-3 left-3 z-10 max-w-[55%] rounded-control border border-border-subtle bg-slate-900/90 px-2.5 py-1 text-label font-mono text-text-secondary backdrop-blur-sm">
        Click a worker, then click ground to walk. Drag a worker to move.
      </div>
    </div>
  );

  const isTabletCollapsible = breakpoint === "tablet";

  return (
    <div
      className={`flex flex-col gap-3 ${
        breakpoint === "mobile" ? "pb-16" : ""
      }`}
    >
      <AlertBanner
        incident={bannerIncident}
        muted={muted}
        onToggleMute={handleToggleMute}
        onAcknowledge={(id) => void handleAcknowledge(id)}
        onDismiss={handleDismissBanner}
      />

      {breakpoint === "desktop" && (
        <div className="grid grid-cols-[minmax(250px,22%)_minmax(0,1fr)_minmax(290px,24%)] gap-3 h-[calc(100dvh-148px)] min-h-[540px]">
          <aside className="space-y-3 overflow-y-auto pr-1">
            <ScenarioBar
              scenarios={config.scenarios}
              activeScenario={siteState.scenario}
            />
            <EnvironmentPanel
              config={config}
              environment={siteState.environment}
            />
            <WorkerPanel config={config} worker={selectedWorker} />
            <PhonesPanel />
            <BroadcastPanel config={config} />
          </aside>

          {canvasBlock}

          <aside className="space-y-3 overflow-y-auto pr-1">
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
      )}

      {breakpoint === "laptop" && (
        <div className="space-y-3">
          {canvasBlock}
          <div className="grid grid-cols-2 gap-3 items-start">
            <div className="space-y-3">
              <ScenarioBar
                scenarios={config.scenarios}
                activeScenario={siteState.scenario}
              />
              <EnvironmentPanel
                config={config}
                environment={siteState.environment}
              />
              <WorkerPanel config={config} worker={selectedWorker} />
            </div>
            <div className="space-y-3">
              <MqttConsole
                latestMqtt={latestMqtt}
                maxLogSize={config.simulation.mqtt_log_size}
              />
              <IncidentFeed
                incidents={incidents}
                onAcknowledge={handleAcknowledge}
                onClearAll={handleClearAllIncidents}
              />
            </div>
          </div>
        </div>
      )}

      {breakpoint === "tablet" && (
        <div className="space-y-3">
          {canvasBlock}
          <div className="space-y-2.5">
            <ScenarioBar
              scenarios={config.scenarios}
              activeScenario={siteState.scenario}
              collapsible={isTabletCollapsible}
              defaultOpen={true}
            />
            <EnvironmentPanel
              config={config}
              environment={siteState.environment}
              collapsible={isTabletCollapsible}
              defaultOpen={false}
            />
            <WorkerPanel
              config={config}
              worker={selectedWorker}
              collapsible={isTabletCollapsible}
              defaultOpen={false}
            />
            <MqttConsole
              latestMqtt={latestMqtt}
              maxLogSize={config.simulation.mqtt_log_size}
              collapsible={isTabletCollapsible}
              defaultOpen={false}
            />
            <IncidentFeed
              incidents={incidents}
              onAcknowledge={handleAcknowledge}
              onClearAll={handleClearAllIncidents}
              collapsible={isTabletCollapsible}
              defaultOpen={false}
            />
          </div>
        </div>
      )}

      {breakpoint === "mobile" && (
        <>
          {canvasBlock}

          <div className="fixed inset-x-0 bottom-0 z-30 border-t border-border-subtle bg-surface-1/95 px-2 py-1.5 backdrop-blur">
            <div className="grid grid-cols-5 gap-1">
              {MOBILE_SHEET_ITEMS.map(({ id, label, icon: Icon }) => {
                const active = mobileSheet === id;
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setMobileSheet(active ? null : id)}
                    className={`touch-target flex flex-col items-center justify-center gap-0.5 rounded-control border px-1 py-1 text-[11px] font-medium ${
                      active
                        ? "border-accent bg-accent-strong/25 text-text-primary"
                        : "border-transparent text-text-muted hover:text-text-primary"
                    }`}
                  >
                    <Icon className="h-4 w-4" />
                    <span className="truncate">{label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {mobileSheet && (
            <div className="fixed inset-0 z-40 flex flex-col justify-end bg-black/60">
              <div className="max-h-[75dvh] overflow-y-auto rounded-t-2xl border-t border-border-strong bg-surface-0 p-3 shadow-panel">
                <div className="mb-2 flex items-center justify-between">
                  <span className="text-xs font-semibold uppercase tracking-wider text-accent">
                    {MOBILE_SHEET_ITEMS.find((i) => i.id === mobileSheet)?.label}
                  </span>
                  <Button
                    variant="ghost"
                    iconOnly
                    aria-label="Close panel"
                    onClick={() => setMobileSheet(null)}
                  >
                    <X className="h-4 w-4" />
                  </Button>
                </div>

                {mobileSheet === "scenarios" && (
                  <ScenarioBar
                    scenarios={config.scenarios}
                    activeScenario={siteState.scenario}
                  />
                )}
                {mobileSheet === "sensors" && (
                  <EnvironmentPanel
                    config={config}
                    environment={siteState.environment}
                  />
                )}
                {mobileSheet === "worker" && (
                  <WorkerPanel config={config} worker={selectedWorker} />
                )}
                {mobileSheet === "mqtt" && (
                  <MqttConsole
                    latestMqtt={latestMqtt}
                    maxLogSize={config.simulation.mqtt_log_size}
                  />
                )}
                {mobileSheet === "incidents" && (
                  <IncidentFeed
                    incidents={incidents}
                    onAcknowledge={handleAcknowledge}
                    onClearAll={handleClearAllIncidents}
                  />
                )}
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}
