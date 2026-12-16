import { useEffect, useRef, useState } from "react";

import { API_BASE, getPublicConfig, getSiteState, getSupervisorKey } from "./client";
import type { Incident, MqttMessage, PublicConfig, SiteState } from "./types";

export const WS_STREAM_PATH = "/ws/stream";

export type StreamStatus = "connecting" | "live" | "polling" | "offline";

interface StreamFrame {
  type: "hello" | "state" | "mqtt" | "incident";
  data: unknown;
}

export function wsUrlFromApiBase(apiBase: string): string {
  const base = apiBase.replace(/\/+$/, "");
  const wsBase = base.replace(/^http/i, "ws");
  const key = getSupervisorKey();
  const suffix = key ? `?key=${encodeURIComponent(key)}` : "";
  return `${wsBase}${WS_STREAM_PATH}${suffix}`;
}

export function usePublicConfig(): {
  config: PublicConfig | null;
  loading: boolean;
  error: string | null;
} {
  const [config, setConfig] = useState<PublicConfig | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    getPublicConfig()
      .then((cfg) => {
        if (!cancelled) {
          setConfig(cfg);
          setError(null);
          setLoading(false);
        }
      })
      .catch((err: unknown) => {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : "Failed to load configuration");
          setLoading(false);
        }
      });
    return () => {
      cancelled = true;
    };
  }, []);

  return { config, loading, error };
}

export function useSiteStream(config: PublicConfig | null): {
  status: StreamStatus;
  siteState: SiteState | null;
  mqttLog: MqttMessage[];
  incidents: Incident[];
  latestMqtt: { seq: number; message: MqttMessage } | null;
  latestIncident: { seq: number; incident: Incident } | null;
} {
  const [status, setStatus] = useState<StreamStatus>("connecting");
  const [siteState, setSiteState] = useState<SiteState | null>(null);
  const [mqttLog, setMqttLog] = useState<MqttMessage[]>([]);
  const [incidents, setIncidents] = useState<Incident[]>([]);
  const [latestMqtt, setLatestMqtt] = useState<{
    seq: number;
    message: MqttMessage;
  } | null>(null);
  const [latestIncident, setLatestIncident] = useState<{
    seq: number;
    incident: Incident;
  } | null>(null);
  const backoffMsRef = useRef<number>(500);
  const mqttSeqRef = useRef<number>(0);
  const incidentSeqRef = useRef<number>(0);

  useEffect(() => {
    if (!config) return;

    let cancelled = false;
    let ws: WebSocket | null = null;
    let reconnectTimer: number | null = null;
    let pollTimer: number | null = null;

    const maxLog = config.simulation.mqtt_log_size;
    const pollIntervalMs = Math.max(100, Math.round(1000 / config.simulation.tick_hz));
    const wsUrl = wsUrlFromApiBase(API_BASE);

    const stopPolling = () => {
      if (pollTimer !== null) {
        window.clearInterval(pollTimer);
        pollTimer = null;
      }
    };

    const startPolling = () => {
      if (pollTimer !== null || cancelled) return;
      const pollOnce = async () => {
        try {
          const state = await getSiteState();
          if (!cancelled) {
            setSiteState(state);
            setStatus("polling");
          }
        } catch {
          if (!cancelled) {
            setStatus("offline");
          }
        }
      };
      void pollOnce();
      pollTimer = window.setInterval(() => {
        void pollOnce();
      }, pollIntervalMs);
    };

    const connect = () => {
      if (cancelled) return;
      setStatus("connecting");
      try {
        ws = new WebSocket(wsUrl);
      } catch {
        startPolling();
        return;
      }

      ws.onopen = () => {
        if (cancelled) return;
        backoffMsRef.current = 500;
        stopPolling();
        setStatus("live");
      };

      ws.onmessage = (event: MessageEvent<string>) => {
        if (cancelled) return;
        try {
          const frame = JSON.parse(event.data) as StreamFrame;
          if (frame.type === "state") {
            setSiteState(frame.data as SiteState);
          } else if (frame.type === "mqtt") {
            const msg = frame.data as MqttMessage;
            mqttSeqRef.current += 1;
            setLatestMqtt({ seq: mqttSeqRef.current, message: msg });
            setMqttLog((prev) => {
              const next = [msg, ...prev];
              return next.length > maxLog ? next.slice(0, maxLog) : next;
            });
          } else if (frame.type === "incident") {
            const inc = frame.data as Incident;
            incidentSeqRef.current += 1;
            setLatestIncident({ seq: incidentSeqRef.current, incident: inc });
            setIncidents((prev) => {
              const idx = prev.findIndex((item) => item.id === inc.id);
              if (idx >= 0) {
                const copy = [...prev];
                copy[idx] = inc;
                return copy;
              }
              const next = [inc, ...prev];
              return next.length > maxLog ? next.slice(0, maxLog) : next;
            });
          }
        } catch {
          return;
        }
      };

      ws.onerror = () => {
        if (!cancelled) {
          startPolling();
        }
      };

      ws.onclose = () => {
        if (cancelled) return;
        startPolling();
        const delay = backoffMsRef.current;
        backoffMsRef.current = Math.min(delay * 2, 10000);
        reconnectTimer = window.setTimeout(connect, delay);
      };
    };

    connect();

    return () => {
      cancelled = true;
      stopPolling();
      if (reconnectTimer !== null) {
        window.clearTimeout(reconnectTimer);
      }
      if (ws !== null) {
        ws.close();
      }
    };
  }, [config]);

  return { status, siteState, mqttLog, incidents, latestMqtt, latestIncident };
}
