import { useCallback, useEffect, useRef, useState } from "react";

import type { Worker } from "../../api/types";
import {
  getMobileMe,
  WORKER_API_BASE,
  type Broadcast,
  type MobileAlert,
} from "./client";

export type MobileConnectionStatus = "live" | "reconnecting" | "offline";

export const MOBILE_FALLBACK_POLL_MS = 5000;
const INITIAL_BACKOFF_MS = 1000;
const MAX_BACKOFF_MS = 15000;

export function buildMobileWsUrl(token: string): string {
  const base = WORKER_API_BASE.replace(/\/+$/, "");
  if (base.startsWith("http://") || base.startsWith("https://")) {
    const wsBase = base.replace(/^http/, "ws");
    return `${wsBase}/mobile/ws?token=${encodeURIComponent(token)}`;
  }
  const proto = window.location.protocol === "https:" ? "wss:" : "ws:";
  return `${proto}//${window.location.host}${base}/mobile/ws?token=${encodeURIComponent(token)}`;
}

interface UseMobileSocketOptions {
  token: string | null;
  onSessionRevoked: (message: string) => void;
}

export function useMobileSocket({
  token,
  onSessionRevoked,
}: UseMobileSocketOptions) {
  const [status, setStatus] = useState<MobileConnectionStatus>("offline");
  const [worker, setWorker] = useState<Worker | null>(null);
  const [alerts, setAlerts] = useState<MobileAlert[]>([]);
  const [broadcasts, setBroadcasts] = useState<Broadcast[]>([]);

  const backoffRef = useRef(INITIAL_BACKOFF_MS);
  const unmountedRef = useRef(false);

  const fetchMe = useCallback(async (authToken: string) => {
    try {
      const me = await getMobileMe(authToken);
      if (unmountedRef.current) {
        return;
      }
      setWorker(me.worker);
      setAlerts((prev) => {
        const byId = new Map(prev.map((a) => [a.id, a]));
        for (const a of me.active_alerts) {
          byId.set(a.id, a);
        }
        return Array.from(byId.values()).sort((a, b) => b.ts.localeCompare(a.ts));
      });
      setBroadcasts((prev) => {
        const byId = new Map(prev.map((b) => [b.id, b]));
        for (const b of me.pending_broadcasts) {
          byId.set(b.id, b);
        }
        return Array.from(byId.values()).sort((a, b) => b.ts.localeCompare(a.ts));
      });
    } catch {
    }
  }, []);

  useEffect(() => {
    unmountedRef.current = false;
    if (!token) {
      setStatus("offline");
      setWorker(null);
      setAlerts([]);
      setBroadcasts([]);
      return;
    }

    let ws: WebSocket | null = null;
    let reconnectTimer: number | null = null;
    let pollTimer: number | null = null;
    let closedByCleanup = false;

    const startPolling = () => {
      if (pollTimer !== null) {
        return;
      }
      void fetchMe(token);
      pollTimer = window.setInterval(() => {
        void fetchMe(token);
      }, MOBILE_FALLBACK_POLL_MS);
    };

    const stopPolling = () => {
      if (pollTimer !== null) {
        window.clearInterval(pollTimer);
        pollTimer = null;
      }
    };

    const connect = () => {
      if (closedByCleanup || unmountedRef.current) {
        return;
      }
      if (typeof navigator !== "undefined" && navigator.onLine === false) {
        setStatus("offline");
        startPolling();
        return;
      }

      setStatus("reconnecting");
      ws = new WebSocket(buildMobileWsUrl(token));

      ws.onopen = () => {
        if (closedByCleanup) {
          ws?.close();
          return;
        }
        backoffRef.current = INITIAL_BACKOFF_MS;
        setStatus("live");
        stopPolling();
        void fetchMe(token);
      };

      ws.onmessage = (event) => {
        try {
          const frame = JSON.parse(String(event.data)) as {
            type: string;
            data: Record<string, unknown>;
          };
          if (frame.type === "welcome") {
            setStatus("live");
          } else if (frame.type === "state" && frame.data?.worker) {
            setWorker(frame.data.worker as Worker);
          } else if (frame.type === "alert") {
            const alert = frame.data as unknown as MobileAlert;
            setAlerts((prev) => [alert, ...prev.filter((a) => a.id !== alert.id)].slice(0, 50));
          } else if (frame.type === "broadcast") {
            const b = frame.data as unknown as Broadcast;
            setBroadcasts((prev) => [b, ...prev.filter((x) => x.id !== b.id)].slice(0, 50));
          } else if (frame.type === "session_revoked") {
            closedByCleanup = true;
            onSessionRevoked("Session ended, please pair again");
          }
        } catch {
        }
      };

      ws.onclose = () => {
        if (closedByCleanup || unmountedRef.current) {
          return;
        }
        setStatus(
          typeof navigator !== "undefined" && navigator.onLine === false
            ? "offline"
            : "reconnecting"
        );
        startPolling();
        const delay = backoffRef.current;
        backoffRef.current = Math.min(MAX_BACKOFF_MS, backoffRef.current * 2);
        reconnectTimer = window.setTimeout(connect, delay);
      };

      ws.onerror = () => {
        ws?.close();
      };
    };

    const handleOnline = () => {
      if (!closedByCleanup) {
        backoffRef.current = INITIAL_BACKOFF_MS;
        connect();
      }
    };
    const handleOffline = () => {
      setStatus("offline");
      startPolling();
    };

    window.addEventListener("online", handleOnline);
    window.addEventListener("offline", handleOffline);
    connect();

    return () => {
      unmountedRef.current = true;
      closedByCleanup = true;
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("offline", handleOffline);
      if (reconnectTimer !== null) {
        window.clearTimeout(reconnectTimer);
      }
      stopPolling();
      ws?.close();
    };
  }, [fetchMe, onSessionRevoked, token]);

  const markAlertAcked = useCallback((alertId: string) => {
    setAlerts((prev) =>
      prev.map((a) => (a.id === alertId ? { ...a, acknowledged: true } : a))
    );
  }, []);

  const markBroadcastAcked = useCallback((broadcastId: string, workerId: string) => {
    setBroadcasts((prev) =>
      prev.map((b) =>
        b.id === broadcastId && !b.acks.includes(workerId)
          ? { ...b, acks: [...b.acks, workerId] }
          : b
      )
    );
  }, []);

  return {
    status,
    worker,
    alerts,
    broadcasts,
    markAlertAcked,
    markBroadcastAcked,
    refresh: () => (token ? fetchMe(token) : Promise.resolve()),
  };
}
