import { AlertOctagon, Check, Volume2, VolumeX, X } from "lucide-react";

import type { Incident } from "../api/types";
import { LEVEL_STYLES } from "../lib/levels";
import { Badge, Button } from "../ui";

interface AlertBannerProps {
  incident: Incident | null;
  muted: boolean;
  onToggleMute: () => void;
  onAcknowledge: (id: number) => void;
  onDismiss: (id: number) => void;
}

export function AlertBanner({
  incident,
  muted,
  onToggleMute,
  onAcknowledge,
  onDismiss,
}: AlertBannerProps) {
  if (!incident) {
    return (
      <div className="flex items-center justify-end">
        <Button variant="secondary" size="sm" onClick={onToggleMute}>
          {muted ? (
            <VolumeX className="h-3.5 w-3.5 text-text-muted" />
          ) : (
            <Volume2 className="h-3.5 w-3.5 text-accent" />
          )}
          <span className="text-left">
            Buzzer and vibration (simulated wearable alert): {muted ? "Muted" : "On"}
          </span>
        </Button>
      </div>
    );
  }

  const style = LEVEL_STYLES[incident.severity];
  const isCritical = incident.severity === "CRITICAL";

  return (
    <div
      role="alert"
      className={`flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between rounded-panel border px-3 py-2 shadow-panel ${style.bgClass} ${style.borderClass} ${style.textClass} ${
        isCritical ? "animate-critical-pulse" : ""
      }`}
    >
      <div className="flex items-start sm:items-center gap-2 min-w-0">
        <AlertOctagon className="h-4 w-4 shrink-0 mt-0.5 sm:mt-0" />
        <Badge variant="level" level={incident.severity} className="shrink-0">
          {incident.severity}
        </Badge>
        <span className="text-body font-medium break-words">
          {incident.message}
        </span>
      </div>

      <div className="flex flex-wrap items-center gap-1.5 shrink-0">
        <Button
          variant="secondary"
          size="sm"
          onClick={onToggleMute}
          title="Buzzer and vibration (simulated wearable alert)"
        >
          {muted ? <VolumeX className="h-3.5 w-3.5" /> : <Volume2 className="h-3.5 w-3.5" />}
          <span>{muted ? "Muted" : "Buzzer On"}</span>
        </Button>

        <Button
          variant="primary"
          size="sm"
          onClick={() => onAcknowledge(incident.id)}
        >
          <Check className="h-3.5 w-3.5" />
          <span>Acknowledge</span>
        </Button>

        <Button
          variant="ghost"
          iconOnly
          aria-label="Dismiss alert"
          onClick={() => onDismiss(incident.id)}
        >
          <X className="h-3.5 w-3.5" />
        </Button>
      </div>
    </div>
  );
}
