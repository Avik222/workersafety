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
import { Badge, Button, CollapsiblePanel, Toggle } from "../ui";

interface MqttConsoleProps {
  latestMqtt: { seq: number; message: MqttMessage } | null;
  maxLogSize: number;
  collapsible?: boolean;
  defaultOpen?: boolean;
}

const FILTER_OPTIONS: Array<{ value: MqttTopicCategory | "all"; label: string }> = [
  { value: "all", label: "All" },
  { value: "telemetry", label: "telemetry" },
  { value: "risk", label: "risk" },
  { value: "zone", label: "zone" },
  { value: "alerts", label: "alerts" },
];

const TOPIC_COLOR: Record<MqttTopicCategory, string> = {
  telemetry: "text-text-secondary",
  risk: "text-accent",
  zone: "text-violet-300",
  alerts: "text-level-moderate-fg",
};

export function MqttConsole({
  latestMqtt,
  maxLogSize,
  collapsible = false,
  defaultOpen = true,
}: MqttConsoleProps) {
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
    <CollapsiblePanel
      title="Simulated MQTT stream"
      icon={<Terminal className="h-3.5 w-3.5 text-accent" />}
      collapsible={collapsible}
      defaultOpen={defaultOpen}
      className="flex flex-col"
      actions={
        <>
          <Badge variant="accent">{ratePerSec.toFixed(1)} msg/s</Badge>
          <Button
            variant="secondary"
            size="sm"
            onClick={() =>
              dispatch({ type: "set_paused", paused: !state.paused })
            }
          >
            {state.paused ? (
              <>
                <Play className="h-3 w-3 text-level-low" />
                <span>Resume</span>
              </>
            ) : (
              <>
                <Pause className="h-3 w-3 text-level-moderate" />
                <span>Pause</span>
              </>
            )}
          </Button>
          <Button
            variant="secondary"
            size="sm"
            onClick={() => dispatch({ type: "clear" })}
          >
            <Trash2 className="h-3 w-3" />
            <span>Clear</span>
          </Button>
        </>
      }
    >
      <div className="mb-2 flex flex-wrap gap-1">
        {FILTER_OPTIONS.map((opt) => (
          <Toggle
            key={opt.value}
            pressed={state.filter === opt.value}
            onToggle={() => dispatch({ type: "set_filter", filter: opt.value })}
            className="rounded-full px-2.5 py-0.5 font-mono text-label"
          >
            {opt.label}
          </Toggle>
        ))}
      </div>

      <div
        ref={scrollRef}
        onScroll={handleScroll}
        className="h-52 xl:h-60 overflow-y-auto rounded-control border border-border-subtle bg-surface-0 p-2 font-mono text-label leading-relaxed"
      >
        {visibleEntries.length === 0 ? (
          <div className="text-text-muted">Waiting for simulated MQTT messages...</div>
        ) : (
          visibleEntries.map((entry) => {
            const alertSev = getAlertSeverity(entry.message);
            const rowStyle = alertSev
              ? `${LEVEL_STYLES[alertSev].textClass} ${LEVEL_STYLES[alertSev].bgClass} rounded px-1`
              : TOPIC_COLOR[entry.category];
            return (
              <div key={entry.id} className={`whitespace-pre-wrap break-all ${rowStyle}`}>
                <span className="text-text-muted">{formatMqttTime(entry.message.ts)}</span>
                {"  "}
                <span className="font-semibold">{entry.message.topic}</span>
                {"  "}
                <span>{formatMqttPayload(entry.message)}</span>
              </div>
            );
          })
        )}
      </div>
    </CollapsiblePanel>
  );
}
