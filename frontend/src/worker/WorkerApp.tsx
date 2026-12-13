import { Bell, FileWarning, Home, ShieldAlert, User } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import type { PublicConfig } from "../api/types";
import { Panel } from "../ui";
import {
  getMobilePublicConfig,
  setUnauthorizedHandler,
  unpairMobileWorker,
} from "./api/client";
import { useMobileSocket } from "./api/useMobileSocket";
import { OfflineEventQueue, type OfflineQueueSnapshot } from "./queue";
import { AlertsScreen } from "./screens/AlertsScreen";
import { HomeScreen } from "./screens/HomeScreen";
import { MeScreen } from "./screens/MeScreen";
import { PairScreen } from "./screens/PairScreen";
import { ReportScreen } from "./screens/ReportScreen";
import {
  clearSession,
  loadSession,
  saveSession,
  type WorkerSession,
} from "./session";
import { useTelemetryLoop } from "./telemetry";

type WorkerTab = "home" | "alerts" | "report" | "me";

export function WorkerApp() {
  const [config, setConfig] = useState<PublicConfig | null>(null);
  const [configError, setConfigError] = useState<string | null>(null);
  const [session, setSession] = useState<WorkerSession | null>(() => loadSession());
  const [pairNotice, setPairNotice] = useState<string | null>(null);
  const [tab, setTab] = useState<WorkerTab>("home");

  const [batteryPct, setBatteryPct] = useState<number | null>(null);
  const [charging, setCharging] = useState<boolean | undefined>(undefined);
  const [simHeartRate, setSimHeartRate] = useState<number>(78);
  const [wakeLockEnabled, setWakeLockEnabled] = useState<boolean>(true);
  const wakeLockRef = useRef<WakeLockSentinel | null>(null);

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
    nav.getBattery().then((bat) => {
      if (!mounted) {
        return;
      }
      batRef = bat;
      sync();
      bat.addEventListener("levelchange", sync);
      bat.addEventListener("chargingchange", sync);
    }).catch(() => {});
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

  useTelemetryLoop({
    token: session?.token ?? null,
    intervalSeconds: config?.mobile.telemetry_interval_s ?? 5,
    buildPayload: () => ({
      ts: new Date().toISOString(),
      battery_pct: batteryPct ?? undefined,
      charging,
      heart_rate_bpm: simHeartRate,
      heart_rate_source: "simulated",
      motion: { state: "unknown" },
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
          setTab("home");
        }}
      />
    );
  }

  const unreadCount =
    alerts.filter((a) => !a.acknowledged).length +
    broadcasts.filter(
      (b) => b.requires_ack && !b.acks.includes(session.workerId)
    ).length;

  return (
    <div className="mx-auto flex min-h-[100dvh] max-w-md flex-col pb-20">
      <main className="flex-1 px-3 py-3">
        {tab === "home" && (
          <HomeScreen
            config={config}
            workerName={session.workerName}
            worker={worker}
            connectionStatus={connectionStatus}
            queue={queueSnap}
            batteryPct={batteryPct}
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
        {tab === "report" && <ReportScreen />}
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
            onToggleWakeLock={() => setWakeLockEnabled((v) => !v)}
            onChangeSimHeartRate={setSimHeartRate}
            onUnpair={() => {
              void unpairMobileWorker(session.token).catch(() => {});
              clearSession();
              setSession(null);
              setPairNotice(null);
            }}
          />
        )}
      </main>

      <button
        type="button"
        aria-label="SOS emergency button"
        onClick={() => setTab("alerts")}
        className="fixed bottom-20 right-4 z-30 flex h-14 w-14 items-center justify-center rounded-full border-2 border-red-300 bg-red-600 text-white shadow-lg active:scale-95"
      >
        <ShieldAlert className="h-6 w-6" />
      </button>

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
