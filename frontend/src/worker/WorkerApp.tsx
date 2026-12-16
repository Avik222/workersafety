import { Bell, FileWarning, Home, User } from "lucide-react";
import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from "react";

import type { PublicConfig } from "../api/types";
import { Panel } from "../ui";
import {
  getMobilePublicConfig,
  setUnauthorizedHandler,
  unpairMobileWorker,
} from "./api/client";
import { useMobileSocket } from "./api/useMobileSocket";
import { AlertOverlay, type ActiveOverlayItem } from "./components/AlertOverlay";
import { audioManager } from "../lib/audioManager";
import { FallOverlay } from "./components/FallOverlay";
import { SosButton, SosOverlay } from "./components/SosOverlay";
import { createInitialFallFlowState, fallFlowReducer } from "./fallFlow";
import { playWorkerAlertTone, vibrateWorker } from "./feedback";
import { classifyMotionState, FallDetector } from "./motion/fallDetector";
import {
  getMotionSensorStatus,
  requestMotionPermission,
  subscribeDeviceMotion,
  type MotionSample,
  type MotionSensorStatus,
} from "./motion/sensors";
import { playMotionTrace } from "./motion/simulator";
import type { MotionTraceName } from "./motion/traces";
import { OfflineEventQueue, type OfflineQueueSnapshot } from "./queue";
import { AlertsScreen } from "./screens/AlertsScreen";
import { HomeScreen } from "./screens/HomeScreen";
import { MeScreen } from "./screens/MeScreen";
import { PairScreen } from "./screens/PairScreen";
import { PermissionsScreen } from "./screens/PermissionsScreen";
import { ReportScreen, type SubmittedHazardReport } from "./screens/ReportScreen";
import {
  clearSession,
  loadSession,
  saveSession,
  type WorkerSession,
} from "./session";
import { createInitialSosFlowState, sosFlowReducer } from "./sosFlow";
import { useTelemetryLoop } from "./telemetry";

type WorkerTab = "home" | "alerts" | "report" | "me";

export function WorkerApp() {
  const [config, setConfig] = useState<PublicConfig | null>(null);
  const [configError, setConfigError] = useState<string | null>(null);
  const [session, setSession] = useState<WorkerSession | null>(() => loadSession());
  const [pairNotice, setPairNotice] = useState<string | null>(null);
  const [needsPermissions, setNeedsPermissions] = useState<boolean>(false);
  const [tab, setTab] = useState<WorkerTab>("home");

  const [batteryPct, setBatteryPct] = useState<number | null>(null);
  const [charging, setCharging] = useState<boolean | undefined>(undefined);
  const [simHeartRate, setSimHeartRate] = useState<number>(78);
  const [wakeLockEnabled, setWakeLockEnabled] = useState<boolean>(true);
  const [sensorStatus, setSensorStatus] = useState<MotionSensorStatus>(() =>
    getMotionSensorStatus()
  );
  const [activeTrace, setActiveTrace] = useState<MotionTraceName | null>(null);
  const [recentReports, setRecentReports] = useState<SubmittedHazardReport[]>([]);
  const [dismissedIds, setDismissedIds] = useState<Set<string>>(() => new Set());

  const wakeLockRef = useRef<WakeLockSentinel | null>(null);
  const motionWindowRef = useRef<MotionSample[]>([]);
  const motionStateRef = useRef<"still" | "walking" | "unknown">("unknown");
  const fallDetectorRef = useRef<FallDetector | null>(null);

  const [fallState, dispatchFall] = useReducer(
    fallFlowReducer,
    undefined,
    createInitialFallFlowState
  );
  const [sosState, dispatchSos] = useReducer(
    sosFlowReducer,
    undefined,
    createInitialSosFlowState
  );

  const queue = useMemo(() => new OfflineEventQueue(100), []);
  const [queueSnap, setQueueSnap] = useState<OfflineQueueSnapshot>(() =>
    queue.snapshot()
  );

  useEffect(() => {
    const unsub = queue.subscribe(setQueueSnap);
    const onOnline = () => void queue.flush();
    window.addEventListener("online", onOnline);
    return () => {
      unsub();
      window.removeEventListener("online", onOnline);
    };
  }, [queue]);

  useEffect(() => {
    queue.setToken(session?.token ?? null);
  }, [queue, session]);

  useEffect(() => {
    getMobilePublicConfig()
      .then((cfg) => {
        setConfig(cfg);
        queue.setMaxItems(cfg.mobile.offline_queue.max_items);
        fallDetectorRef.current = new FallDetector(cfg.mobile.fall);
      })
      .catch((err) => {
        setConfigError(err instanceof Error ? err.message : "Failed to load config");
      });
  }, [queue]);

  const handleSessionEnded = useCallback((message: string) => {
    clearSession();
    setSession(null);
    setPairNotice(message);
  }, []);

  useEffect(() => {
    setUnauthorizedHandler(handleSessionEnded);
    return () => setUnauthorizedHandler(null);
  }, [handleSessionEnded]);

  useEffect(() => {
    const nav = navigator as Navigator & {
      getBattery?: () => Promise<{
        level: number;
        charging: boolean;
        addEventListener: (ev: string, cb: () => void) => void;
        removeEventListener: (ev: string, cb: () => void) => void;
      }>;
    };
    if (!nav.getBattery) {
      return;
    }
    let mounted = true;
    let batRef: Awaited<ReturnType<NonNullable<typeof nav.getBattery>>> | null = null;
    const sync = () => {
      if (!mounted || !batRef) {
        return;
      }
      setBatteryPct(Math.round(batRef.level * 100));
      setCharging(batRef.charging);
    };
    nav
      .getBattery()
      .then((bat) => {
        if (!mounted) {
          return;
        }
        batRef = bat;
        sync();
        bat.addEventListener("levelchange", sync);
        bat.addEventListener("chargingchange", sync);
      })
      .catch(() => {});
    return () => {
      mounted = false;
      if (batRef) {
        batRef.removeEventListener("levelchange", sync);
        batRef.removeEventListener("chargingchange", sync);
      }
    };
  }, []);

  const wakeLockSupported =
    typeof navigator !== "undefined" && "wakeLock" in navigator;

  useEffect(() => {
    if (!session || !wakeLockEnabled || !wakeLockSupported) {
      if (wakeLockRef.current) {
        void wakeLockRef.current.release().catch(() => {});
        wakeLockRef.current = null;
      }
      return;
    }
    const requestLock = () => {
      if (document.visibilityState === "visible") {
        void navigator.wakeLock
          .request("screen")
          .then((sentinel) => {
            wakeLockRef.current = sentinel;
          })
          .catch(() => {});
      }
    };
    const handleVis = () => {
      if (document.visibilityState === "visible") {
        requestLock();
      } else if (wakeLockRef.current) {
        void wakeLockRef.current.release().catch(() => {});
        wakeLockRef.current = null;
      }
    };
    requestLock();
    document.addEventListener("visibilitychange", handleVis);
    return () => {
      document.removeEventListener("visibilitychange", handleVis);
      if (wakeLockRef.current) {
        void wakeLockRef.current.release().catch(() => {});
        wakeLockRef.current = null;
      }
    };
  }, [session, wakeLockEnabled, wakeLockSupported]);

  const handleMotionSample = useCallback(
    (sample: MotionSample) => {
      const win = motionWindowRef.current;
      win.push(sample);
      if (win.length > 25) {
        win.shift();
      }
      motionStateRef.current = classifyMotionState(win);

      const detector = fallDetectorRef.current;
      if (detector && config && session) {
        const res = detector.push(sample);
        if (res.suspected) {
          dispatchFall({
            type: "suspected",
            countdownS: config.mobile.fall.confirm_countdown_s,
          });
        }
      }
    },
    [config, session]
  );

  useEffect(() => {
    if (!session || sensorStatus !== "active") {
      return;
    }
    return subscribeDeviceMotion(handleMotionSample);
  }, [handleMotionSample, sensorStatus, session]);

  useEffect(() => {
    if (fallState.phase !== "countdown") {
      return;
    }
    const timer = window.setInterval(() => {
      playWorkerAlertTone("CRITICAL", false);
      vibrateWorker([300, 150, 300]);
      dispatchFall({ type: "tick" });
    }, 1000);
    return () => window.clearInterval(timer);
  }, [fallState.phase]);

  const prevFallPhaseRef = useRef(fallState.phase);
  useEffect(() => {
    if (
      prevFallPhaseRef.current === "countdown" &&
      fallState.phase === "notified" &&
      fallState.confirmedBy === "timeout"
    ) {
      queue.enqueue("fall_confirmed", { confirmed_by: "timeout" });
    }
    prevFallPhaseRef.current = fallState.phase;
  }, [fallState.confirmedBy, fallState.phase, queue]);

  useEffect(() => {
    if (sosState.phase !== "sent_cancellable") {
      return;
    }
    const timer = window.setInterval(() => {
      dispatchSos({ type: "cancel_tick" });
    }, 1000);
    return () => window.clearInterval(timer);
  }, [sosState.phase]);

  const {
    status: connectionStatus,
    worker,
    alerts,
    broadcasts,
    markAlertAcked,
    markBroadcastAcked,
  } = useMobileSocket({
    token: session?.token ?? null,
    onSessionRevoked: handleSessionEnded,
  });

  useEffect(() => {
    const helpAck = alerts.find(
      (a) => a.kind === "help_acknowledged" && !a.acknowledged
    );
    if (helpAck) {
      dispatchFall({ type: "help_acknowledged", ts: helpAck.ts });
      dispatchSos({ type: "help_acknowledged", ts: helpAck.ts });
    }
  }, [alerts]);

  useTelemetryLoop({
    token: session?.token ?? null,
    intervalSeconds: config?.mobile.telemetry_interval_s ?? 5,
    buildPayload: () => ({
      ts: new Date().toISOString(),
      battery_pct: batteryPct ?? undefined,
      charging,
      heart_rate_bpm: simHeartRate,
      heart_rate_source: "simulated",
      motion: { state: motionStateRef.current },
    }),
  });

  if (configError) {
    return (
      <div className="mx-auto max-w-md p-4">
        <Panel className="border-red-500/40 bg-red-950/40 text-xs text-red-200">
          Failed to load site configuration: {configError}
        </Panel>
      </div>
    );
  }

  if (!config) {
    return (
      <div className="mx-auto max-w-md p-6 text-center text-xs text-text-muted">
        Loading Worker Safety Phone...
      </div>
    );
  }

  if (!session) {
    return (
      <PairScreen
        notice={pairNotice}
        onPaired={(next) => {
          saveSession(next);
          setSession(next);
          setPairNotice(null);
          setNeedsPermissions(true);
          setTab("home");
        }}
      />
    );
  }

  if (needsPermissions) {
    return (
      <PermissionsScreen
        workerName={session.workerName}
        onDone={() => setNeedsPermissions(false)}
      />
    );
  }

  const unreadCount =
    alerts.filter((a) => !a.acknowledged).length +
    broadcasts.filter(
      (b) => b.requires_ack && !b.acks.includes(session.workerId)
    ).length;

  let overlayItem: ActiveOverlayItem | null = null;
  const pendingBroadcast = broadcasts.find(
    (b) =>
      b.requires_ack &&
      !b.acks.includes(session.workerId) &&
      !dismissedIds.has(`b:${b.id}`)
  );
  const lastNotifiedBroadcastRef = useRef<string | null>(null);
  useEffect(() => {
    if (!pendingBroadcast || lastNotifiedBroadcastRef.current === pendingBroadcast.id) {
      return;
    }
    lastNotifiedBroadcastRef.current = pendingBroadcast.id;
    audioManager.playCategory("broadcast", [200, 100, 200]);
    if (typeof Notification !== "undefined" && Notification.permission === "granted") {
      try {
        new Notification("Supervisor Broadcast", { body: pendingBroadcast.message });
      } catch {
      }
    }
  }, [pendingBroadcast]);

  if (pendingBroadcast) {
    overlayItem = {
      id: pendingBroadcast.id,
      source: "broadcast",
      severity: pendingBroadcast.severity,
      title: "Supervisor Broadcast",
      message: pendingBroadcast.message,
      requiresAck: pendingBroadcast.requires_ack,
    };
  } else {
    const activeAlert = alerts.find(
      (a) =>
        !a.acknowledged &&
        a.kind !== "help_acknowledged" &&
        !dismissedIds.has(`a:${a.id}`)
    );
    if (activeAlert) {
      overlayItem = {
        id: activeAlert.id,
        source: "alert",
        severity: activeAlert.severity,
        title: activeAlert.kind.replace("_", " "),
        message: activeAlert.message,
        requiresAck: activeAlert.requires_ack,
      };
    }
  }

  const offline = connectionStatus === "offline";

  return (
    <div className="mx-auto flex min-h-[100dvh] max-w-md flex-col pb-20">
      <AlertOverlay
        item={overlayItem}
        vibrationPatterns={config.mobile.alerts.vibration_patterns}
        onAcknowledge={(item) => {
          if (item.source === "alert") {
            markAlertAcked(item.id);
            queue.enqueue("ack_alert", { alert_id: item.id });
          } else {
            markBroadcastAcked(item.id, session.workerId);
            queue.enqueue("ack_broadcast", { broadcast_id: item.id });
          }
        }}
        onDismiss={(item) => {
          setDismissedIds((prev) => {
            const next = new Set(prev);
            next.add(`${item.source === "alert" ? "a" : "b"}:${item.id}`);
            return next;
          });
        }}
      />

      <FallOverlay
        state={fallState}
        offline={offline}
        onImOk={() => {
          dispatchFall({ type: "cancel" });
          queue.enqueue("fall_cancelled", {});
        }}
        onNeedHelp={() => {
          dispatchFall({ type: "confirm_worker" });
          queue.enqueue("fall_confirmed", { confirmed_by: "worker" });
        }}
        onDismiss={() => dispatchFall({ type: "dismiss" })}
      />

      <SosOverlay
        state={sosState}
        offline={offline}
        onCancelSos={() => {
          dispatchSos({ type: "cancel_sos" });
          queue.enqueue("sos_cancelled", {});
        }}
        onDismiss={() => dispatchSos({ type: "dismiss" })}
      />

      <main className="flex-1 px-3 py-3">
        {tab === "home" && (
          <HomeScreen
            config={config}
            token={session.token}
            workerName={session.workerName}
            worker={worker}
            connectionStatus={connectionStatus}
            queue={queueSnap}
            batteryPct={batteryPct}
            sensorStatus={sensorStatus}
            onEnableSensors={() => {
              void requestMotionPermission().then(setSensorStatus);
            }}
            onSelfReportPpe={(helmetOn, vestOn) => {
              queue.enqueue("ppe_check", {
                helmet: helmetOn ? "worn" : "missing",
                vest: vestOn ? "worn" : "missing",
                source: "self_report",
              });
            }}
            onScanCompleted={() => {}}
            onTapMap={(x, z) => {
              queue.enqueue("position", { x, z, mode: "walk" });
            }}
          />
        )}
        {tab === "alerts" && (
          <AlertsScreen
            alerts={alerts}
            broadcasts={broadcasts}
            workerId={session.workerId}
            onAckAlert={(alertId) => {
              markAlertAcked(alertId);
              queue.enqueue("ack_alert", { alert_id: alertId });
            }}
            onAckBroadcast={(broadcastId) => {
              markBroadcastAcked(broadcastId, session.workerId);
              queue.enqueue("ack_broadcast", { broadcast_id: broadcastId });
            }}
          />
        )}
        {tab === "report" && (
          <ReportScreen
            config={config}
            offline={offline}
            recentReports={recentReports}
            onSubmitReport={(hazardType, note, photoRef) => {
              const ev = queue.enqueue("hazard_report", {
                hazard_type: hazardType,
                note: note || undefined,
                photo_ref: photoRef,
              });
              setRecentReports((prev) => [
                {
                  id: ev.client_id,
                  hazardType,
                  note,
                  ts: ev.ts,
                  offline,
                },
                ...prev.slice(0, 19),
              ]);
            }}
          />
        )}
        {tab === "me" && (
          <MeScreen
            config={config}
            workerId={session.workerId}
            workerName={session.workerName}
            connectionStatus={connectionStatus}
            queue={queueSnap}
            wakeLockEnabled={wakeLockEnabled}
            wakeLockSupported={wakeLockSupported}
            simHeartRate={simHeartRate}
            activeTrace={activeTrace}
            onToggleWakeLock={() => setWakeLockEnabled((v) => !v)}
            onChangeSimHeartRate={setSimHeartRate}
            onSimulateMotion={(trace) => {
              setActiveTrace(trace);
              playMotionTrace(trace, handleMotionSample, () => setActiveTrace(null));
            }}
            onUnpair={() => {
              void unpairMobileWorker(session.token).catch(() => {});
              clearSession();
              setSession(null);
              setPairNotice(null);
            }}
          />
        )}
      </main>

      <SosButton
        holdMs={config.mobile.sos.hold_ms}
        onHoldStart={() => dispatchSos({ type: "hold_start" })}
        onHoldCancel={() => dispatchSos({ type: "hold_cancel" })}
        onHoldComplete={() => {
          dispatchSos({
            type: "hold_complete",
            cancelWindowS: config.mobile.sos.cancel_window_s,
          });
          queue.enqueue("sos", {});
        }}
      />

      <nav className="fixed bottom-0 left-0 right-0 z-20 mx-auto flex max-w-md border-t border-border-subtle bg-surface-1 pb-[env(safe-area-inset-bottom)]">
        {(
          [
            { id: "home", label: "Home", icon: Home },
            { id: "alerts", label: "Alerts", icon: Bell },
            { id: "report", label: "Report", icon: FileWarning },
            { id: "me", label: "Me", icon: User },
          ] as const
        ).map(({ id, label, icon: Icon }) => (
          <button
            key={id}
            type="button"
            onClick={() => setTab(id)}
            className={`relative flex min-h-[56px] flex-1 flex-col items-center justify-center gap-0.5 text-[11px] font-medium ${
              tab === id ? "text-accent" : "text-text-muted"
            }`}
          >
            <Icon className="h-5 w-5" />
            <span>{label}</span>
            {id === "alerts" && unreadCount > 0 && (
              <span className="absolute top-1.5 right-1/4 rounded-full bg-red-600 px-1.5 text-[10px] font-bold text-white">
                {unreadCount}
              </span>
            )}
          </button>
        ))}
      </nav>
    </div>
  );
}
