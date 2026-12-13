import { Megaphone, Send } from "lucide-react";
import { useEffect, useState } from "react";

import { createBroadcast, getBroadcasts } from "../api/client";
import type { PublicConfig, RiskLevel } from "../api/types";
import { Badge, Button, Panel, PanelHeader, Toggle } from "../ui";

interface BroadcastPanelProps {
  config: PublicConfig;
}

interface BroadcastItem {
  id: string;
  ts: string;
  message: string;
  severity: string;
  target: "all" | string[];
  requires_ack: boolean;
  acks: string[];
}

const BROADCAST_POLL_MS = 5000;

export function BroadcastPanel({ config }: BroadcastPanelProps) {
  const [message, setMessage] = useState("");
  const [severity, setSeverity] = useState<RiskLevel>("HIGH");
  const [target, setTarget] = useState<"all" | string>("all");
  const [requiresAck, setRequiresAck] = useState(true);
  const [items, setItems] = useState<BroadcastItem[]>([]);
  const [sending, setSending] = useState(false);

  const load = () => {
    getBroadcasts()
      .then(setItems)
      .catch(() => {});
  };

  useEffect(() => {
    load();
    const timer = window.setInterval(load, BROADCAST_POLL_MS);
    return () => window.clearInterval(timer);
  }, []);

  const send = async (msg: string, sev: RiskLevel, ack: boolean) => {
    if (!msg.trim()) {
      return;
    }
    setSending(true);
    try {
      await createBroadcast({
        message: msg.trim(),
        severity: sev,
        target: target === "all" ? "all" : [target],
        requires_ack: ack,
      });
      setMessage("");
      load();
    } finally {
      setSending(false);
    }
  };

  return (
    <Panel>
      <PanelHeader
        title="Broadcasts"
        icon={<Megaphone className="h-4 w-4 text-accent" />}
      />

      <div className="mt-2 space-y-2 text-xs">
        <div className="flex flex-wrap gap-1">
          {config.mobile.broadcast_templates.map((tpl) => (
            <Button
              key={tpl.label}
              variant="secondary"
              size="sm"
              disabled={sending}
              onClick={() => void send(tpl.message, tpl.severity, tpl.requires_ack)}
            >
              {tpl.label}
            </Button>
          ))}
        </div>

        <input
          type="text"
          value={message}
          onChange={(e) => setMessage(e.target.value)}
          placeholder="Custom broadcast message..."
          className="w-full rounded-control border border-border-subtle bg-surface-2 px-2.5 py-1.5 text-xs text-text-primary focus:border-accent focus:outline-none"
        />

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={severity}
            onChange={(e) => setSeverity(e.target.value as RiskLevel)}
            className="rounded-control border border-border-subtle bg-surface-2 px-2 py-1 text-xs text-text-primary"
          >
            <option value="LOW">LOW</option>
            <option value="MODERATE">MODERATE</option>
            <option value="HIGH">HIGH</option>
            <option value="CRITICAL">CRITICAL</option>
          </select>

          <select
            value={target}
            onChange={(e) => setTarget(e.target.value)}
            className="rounded-control border border-border-subtle bg-surface-2 px-2 py-1 text-xs text-text-primary"
          >
            <option value="all">All workers</option>
            {config.site.workers.map((w) => (
              <option key={w.id} value={w.id}>
                {w.name}
              </option>
            ))}
          </select>

          <Toggle pressed={requiresAck} onToggle={() => setRequiresAck((v) => !v)}>
            Require ack
          </Toggle>

          <Button
            variant="primary"
            size="sm"
            disabled={sending || !message.trim()}
            onClick={() => void send(message, severity, requiresAck)}
          >
            <Send className="h-3.5 w-3.5" />
            <span>Send</span>
          </Button>
        </div>

        {items.length > 0 && (
          <div className="max-h-36 space-y-1 overflow-y-auto pt-1">
            {items.slice(0, 5).map((b) => (
              <div
                key={b.id}
                className="rounded-control border border-border-subtle bg-surface-2 px-2 py-1.5"
              >
                <div className="flex items-center justify-between gap-1">
                  <Badge variant="level" level={b.severity as RiskLevel}>
                    {b.severity}
                  </Badge>
                  <span className="font-mono text-[11px] text-text-muted">
                    acks: {b.acks.length}
                  </span>
                </div>
                <div className="mt-0.5 text-text-secondary">{b.message}</div>
              </div>
            ))}
          </div>
        )}
      </div>
    </Panel>
  );
}
