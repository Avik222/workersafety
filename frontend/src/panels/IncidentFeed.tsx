import { useState } from "react";
import {
  Activity,
  AlertOctagon,
  AlertTriangle,
  Bell,
  Check,
  Flame,
  HardHat,
  MapPin,
  ShieldAlert,
  Trash2,
  Volume2,
  Wind,
} from "lucide-react";

import type { Incident, IncidentType, RiskLevel } from "../api/types";
import { formatRelativeTime } from "../lib/incidents";
import { Badge, Button, CollapsiblePanel, EmptyState, Toggle } from "../ui";

interface IncidentFeedProps {
  incidents: Incident[];
  onAcknowledge: (id: number) => Promise<void>;
  onClearAll: () => Promise<void>;
  collapsible?: boolean;
  defaultOpen?: boolean;
}

const SEVERITY_FILTERS: Array<RiskLevel | "ALL"> = [
  "ALL",
  "CRITICAL",
  "HIGH",
  "MODERATE",
  "LOW",
];

function IncidentTypeIcon({ type }: { type: IncidentType }) {
  switch (type) {
    case "fall":
      return <AlertTriangle className="h-3.5 w-3.5 text-red-400 shrink-0" />;
    case "sos":
      return <ShieldAlert className="h-3.5 w-3.5 text-rose-400 shrink-0" />;
    case "zone_breach":
      return <MapPin className="h-3.5 w-3.5 text-orange-400 shrink-0" />;
    case "gas_exceedance":
      return <Wind className="h-3.5 w-3.5 text-purple-400 shrink-0" />;
    case "heat_exceedance":
      return <Flame className="h-3.5 w-3.5 text-amber-400 shrink-0" />;
    case "noise_exceedance":
      return <Volume2 className="h-3.5 w-3.5 text-sky-400 shrink-0" />;
    case "ppe_violation":
      return <HardHat className="h-3.5 w-3.5 text-yellow-400 shrink-0" />;
    case "risk_level":
    default:
      return <Activity className="h-3.5 w-3.5 text-amber-400 shrink-0" />;
  }
}

export function IncidentFeed({
  incidents,
  onAcknowledge,
  onClearAll,
  collapsible = false,
  defaultOpen = true,
}: IncidentFeedProps) {
  const [severityFilter, setSeverityFilter] = useState<RiskLevel | "ALL">("ALL");
  const [confirmClear, setConfirmClear] = useState(false);
  const [ackingId, setAckingId] = useState<number | null>(null);

  const filtered =
    severityFilter === "ALL"
      ? incidents
      : incidents.filter((inc) => inc.severity === severityFilter);

  const handleAck = async (id: number) => {
    setAckingId(id);
    try {
      await onAcknowledge(id);
    } finally {
      setAckingId(null);
    }
  };

  const handleConfirmClear = async () => {
    setConfirmClear(false);
    await onClearAll();
  };

  return (
    <CollapsiblePanel
      title={`Incident feed (${filtered.length})`}
      icon={<Bell className="h-3.5 w-3.5 text-level-critical" />}
      collapsible={collapsible}
      defaultOpen={defaultOpen}
      className="flex flex-col"
      actions={
        confirmClear ? (
          <>
            <Button
              variant="danger"
              size="sm"
              onClick={() => void handleConfirmClear()}
            >
              Confirm clear
            </Button>
            <Button
              variant="secondary"
              size="sm"
              onClick={() => setConfirmClear(false)}
            >
              Cancel
            </Button>
          </>
        ) : (
          <Button
            variant="secondary"
            size="sm"
            onClick={() => setConfirmClear(true)}
            disabled={incidents.length === 0}
          >
            <Trash2 className="h-3 w-3" />
            <span>Clear all</span>
          </Button>
        )
      }
    >
      <div className="mb-2 flex flex-wrap gap-1">
        {SEVERITY_FILTERS.map((sev) => (
          <Toggle
            key={sev}
            pressed={severityFilter === sev}
            onToggle={() => setSeverityFilter(sev)}
            className="rounded-full px-2.5 py-0.5 font-mono text-label"
          >
            {sev}
          </Toggle>
        ))}
      </div>

      <div className="h-60 xl:h-72 space-y-1.5 overflow-y-auto pr-1">
        {filtered.length === 0 ? (
          <EmptyState
            icon={<AlertOctagon className="h-4 w-4" />}
            title="No incidents logged"
            className="h-full"
          />
        ) : (
          filtered.map((inc) => (
            <div
              key={inc.id}
              className={`rounded-control border p-2 text-body ${
                inc.acknowledged
                  ? "border-border-subtle bg-surface-0/60 opacity-70"
                  : "border-border-strong bg-surface-0/95"
              }`}
            >
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                  <IncidentTypeIcon type={inc.type} />
                  <Badge variant="level" level={inc.severity}>
                    {inc.severity}
                  </Badge>
                  <span className="text-label font-mono text-text-muted">
                    {formatRelativeTime(inc.ts)}
                  </span>
                  {inc.alert_latency_ms !== null && (
                    <Badge variant="accent">
                      {inc.alert_latency_ms.toFixed(1)}ms
                    </Badge>
                  )}
                </div>

                {inc.acknowledged ? (
                  <span className="inline-flex items-center gap-0.5 text-label font-mono text-level-low-fg">
                    <Check className="h-3 w-3" />
                    Ack
                  </span>
                ) : (
                  <Button
                    variant="primary"
                    size="sm"
                    disabled={ackingId === inc.id}
                    onClick={() => void handleAck(inc.id)}
                  >
                    Acknowledge
                  </Button>
                )}
              </div>

              <p className="mt-1 text-body text-text-primary leading-snug">
                {inc.message}
              </p>
            </div>
          ))
        )}
      </div>
    </CollapsiblePanel>
  );
}
