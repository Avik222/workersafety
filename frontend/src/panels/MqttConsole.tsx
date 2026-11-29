import { useEffect, useReducer, useRef, useState } from "react";
import { Pause, Play, Terminal, Trash2 } from "lucide-react";

import type { MqttMessage } from "../api/types";
import { LEVEL_STYLES } from "../lib/levels";
import {
  computeMessageRate,
  createMqttBufferState,
  filterMqttEntries,
  formatMqttPayload,
  formatMqttTime,
  getAlertSeverity,
  mqttBufferReducer,
  type MqttTopicCategory,
} from "../lib/mqtt";

interface MqttConsoleProps {
  latestMqtt: { seq: number; message: MqttMessage } | null;
  maxLogSize: number;
}

const FILTER_OPTIONS: Array<{ value: MqttTopicCategory | "all"; label: string }> = [
  { value: "all", label: "All" },
  { value: "telemetry", label: "telemetry" },
  { value: "risk", label: "risk" },
  { value: "zone", label: "zone" },
  { value: "alerts", label: "alerts" },
];

const TOPIC_COLOR: Record<MqttTopicCategory, string> = {
  telemetry: "text-slate-300",
  risk: "text-cyan-300",
  zone: "text-violet-300",
  alerts: "text-amber-300",
};

export function MqttConsole({ latestMqtt, maxLogSize }: MqttConsoleProps) {
  const [state, dispatch] = useReducer(
    mqttBufferReducer,
    maxLogSize,
    createMqttBufferState
  );
  const [autoScroll, setAutoScroll] = useState(true);
  const [ratePerSec, setRatePerSec] = useState(0);
  const scrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    dispatch({ type: "set_cap", cap: maxLogSize });
  }, [maxLogSize]);

  useEffect(() => {
    if (!latestMqtt) return;
    dispatch({
      type: "append",
      message: latestMqtt.message,
      receivedAtMs: Date.now(),
    });
  }, [latestMqtt]);

  useEffect(() => {
    const updateRate = () => {
      setRatePerSec(computeMessageRate(state.entries, Date.now()));
    };
    updateRate();
    const id = window.setInterval(updateRate, 1000);
    return () => window.clearInterval(id);
  }, [state.entries]);

  const visibleEntries = filterMqttEntries(state.entries, state.filter);

  useEffect(() => {
    const el = scrollRef.current;
    if (!el || !autoScroll || state.paused) return;
    el.scrollTop = el.scrollHeight;
  }, [visibleEntries.length, autoScroll, state.paused]);

  const handleScroll = () => {
    const el = scrollRef.current;
    if (!el) return;
    const nearBottom = el.scrollHeight - el.scrollTop - el.clientHeight <= 24;
    setAutoScroll(nearBottom);
  };

  return (
    <section className="flex h-72 flex-col rounded-xl border border-slate-800 bg-slate-900/80 p-3">
      <div className="mb-2 flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5">
          <Terminal className="h-3.5 w-3.5 text-cyan-400" />
          <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-200">
            Simulated MQTT stream
          </h2>
        </div>
        <div className="flex items-center gap-1.5">
          <span className="rounded bg-slate-800 px-1.5 py-0.5 text-[10px] font-mono text-cyan-300">
            {ratePerSec.toFixed(1)} msg/s
          </span>
          <button
            type="button"
            onClick={() =>
              dispatch({ type: "set_paused", paused: !state.paused })
            }
            className="inline-flex items-center gap-1 rounded border border-slate-700 bg-slate-800 px-2 py-0.5 text-[11px] text-slate-200 hover:border-cyan-500/60"
          >
            {state.paused ? (
              <>
                <Play className="h-3 w-3 text-emerald-400" />
                <span>Resume</span>
              </>
            ) : (
              <>
                <Pause className="h-3 w-3 text-amber-400" />
                <span>Pause</span>
              </>
            )}
          </button>
          <button
            type="button"
            onClick={() => dispatch({ type: "clear" })}
            className="inline-flex items-center gap-1 rounded border border-slate-700 bg-slate-800 px-2 py-0.5 text-[11px] text-slate-200 hover:border-rose-500/60"
          >
            <Trash2 className="h-3 w-3" />
            <span>Clear</span>
          </button>
        </div>
      </div>

      <div className="mb-2 flex flex-wrap gap-1">
        {FILTER_OPTIONS.map((opt) => (
          <button
            key={opt.value}
            type="button"
            onClick={() => dispatch({ type: "set_filter", filter: opt.value })}
            className={`rounded-full border px-2 py-0.5 text-[10px] font-mono transition ${
              state.filter === opt.value
                ? "border-cyan-400 bg-cyan-500/20 text-cyan-200"
                : "border-slate-700 bg-slate-800/70 text-slate-400 hover:text-slate-200"
            }`}
          >
            {opt.label}
          </button>
        ))}
      </div>

      <div
        ref={scrollRef}
        onScroll={handleScroll}
        className="flex-1 overflow-y-auto rounded-lg border border-slate-800 bg-slate-950 p-2 font-mono text-[11px] leading-relaxed"
      >
        {visibleEntries.length === 0 ? (
          <div className="text-slate-500">Waiting for simulated MQTT messages...</div>
        ) : (
          visibleEntries.map((entry) => {
            const alertSev = getAlertSeverity(entry.message);
            const rowStyle = alertSev
              ? `${LEVEL_STYLES[alertSev].textClass} ${LEVEL_STYLES[alertSev].bgClass} rounded px-1`
              : TOPIC_COLOR[entry.category];
            return (
              <div key={entry.id} className={`whitespace-pre-wrap break-all ${rowStyle}`}>
                <span className="text-slate-500">{formatMqttTime(entry.message.ts)}</span>
                {"  "}
                <span className="font-semibold">{entry.message.topic}</span>
                {"  "}
                <span>{formatMqttPayload(entry.message)}</span>
              </div>
            );
          })
        )}
      </div>
    </section>
  );
}
