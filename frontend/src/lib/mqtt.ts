import type { MqttMessage, RiskLevel } from "../api/types";

export type MqttTopicCategory = "telemetry" | "risk" | "zone" | "alerts";

export interface MqttEntry {
  id: string;
  message: MqttMessage;
  category: MqttTopicCategory;
  receivedAtMs: number;
}

export interface MqttBufferState {
  entries: MqttEntry[];
  paused: boolean;
  filter: MqttTopicCategory | "all";
  cap: number;
}

export type MqttBufferAction =
  | { type: "append"; message: MqttMessage; receivedAtMs: number }
  | { type: "set_paused"; paused: boolean }
  | { type: "set_filter"; filter: MqttTopicCategory | "all" }
  | { type: "set_cap"; cap: number }
  | { type: "clear" };

export function classifyTopic(topic: string): MqttTopicCategory {
  if (topic.endsWith("/alerts") || topic.includes("/alerts")) return "alerts";
  if (topic.includes("/zone/")) return "zone";
  if (topic.endsWith("/risk")) return "risk";
  return "telemetry";
}

export function createMqttBufferState(cap: number): MqttBufferState {
  return {
    entries: [],
    paused: false,
    filter: "all",
    cap: Math.max(1, cap),
  };
}

export function mqttBufferReducer(
  state: MqttBufferState,
  action: MqttBufferAction
): MqttBufferState {
  switch (action.type) {
    case "append": {
      if (state.paused) return state;
      const entry: MqttEntry = {
        id: `${action.message.ts}-${action.message.topic}-${action.receivedAtMs}`,
        message: action.message,
        category: classifyTopic(action.message.topic),
        receivedAtMs: action.receivedAtMs,
      };
      const next = [...state.entries, entry];
      const capped = next.length > state.cap ? next.slice(next.length - state.cap) : next;
      return { ...state, entries: capped };
    }
    case "set_paused":
      return { ...state, paused: action.paused };
    case "set_filter":
      return { ...state, filter: action.filter };
    case "set_cap": {
      const cap = Math.max(1, action.cap);
      const entries =
        state.entries.length > cap
          ? state.entries.slice(state.entries.length - cap)
          : state.entries;
      return { ...state, cap, entries };
    }
    case "clear":
      return { ...state, entries: [] };
  }
}

export function filterMqttEntries(
  entries: MqttEntry[],
  filter: MqttTopicCategory | "all"
): MqttEntry[] {
  if (filter === "all") return entries;
  return entries.filter((entry) => entry.category === filter);
}

export function formatMqttTime(ts: string): string {
  const date = new Date(ts);
  if (Number.isNaN(date.getTime())) return ts;
  return date.toISOString().slice(11, 19);
}

export function formatMqttPayload(message: MqttMessage): string {
  const payload = message.payload;
  const category = classifyTopic(message.topic);
  if (category === "alerts") {
    const severity = typeof payload.severity === "string" ? payload.severity : "";
    const msg = typeof payload.message === "string" ? payload.message : JSON.stringify(payload);
    return severity ? `[${severity}] ${msg}` : msg;
  }
  if (category === "risk") {
    const score = payload.score ?? "?";
    const level = payload.level ?? "?";
    const zone = payload.zone_id ?? "open";
    return `score=${String(score)} level=${String(level)} zone=${String(zone)}`;
  }
  if (category === "zone") {
    const risk = payload.risk as { score?: number; level?: string } | undefined;
    const env = payload.environment as { gas_ppm?: number; heat_c?: number; noise_db?: number } | undefined;
    return `risk=${risk?.score ?? "?"}(${risk?.level ?? "?"}) gas=${env?.gas_ppm ?? "?"} heat=${env?.heat_c ?? "?"}`;
  }
  const pos = payload.position as { x?: number; z?: number } | undefined;
  const sensors = payload.sensors as { heart_rate_bpm?: number; gas_ppm?: number } | undefined;
  if (pos && sensors) {
    return `pos=(${Number(pos.x ?? 0).toFixed(1)},${Number(pos.z ?? 0).toFixed(1)}) hr=${sensors.heart_rate_bpm ?? "?"} gas=${sensors.gas_ppm ?? "?"}`;
  }
  return JSON.stringify(payload);
}

export function getAlertSeverity(message: MqttMessage): RiskLevel | null {
  if (classifyTopic(message.topic) !== "alerts") return null;
  const sev = message.payload.severity;
  if (sev === "LOW" || sev === "MODERATE" || sev === "HIGH" || sev === "CRITICAL") {
    return sev;
  }
  return null;
}

export function computeMessageRate(entries: MqttEntry[], nowMs: number, windowMs = 5000): number {
  const cutoff = nowMs - windowMs;
  let count = 0;
  for (let i = entries.length - 1; i >= 0; i--) {
    if (entries[i].receivedAtMs >= cutoff) {
      count += 1;
    } else {
      break;
    }
  }
  return Number((count / (windowMs / 1000)).toFixed(1));
}
