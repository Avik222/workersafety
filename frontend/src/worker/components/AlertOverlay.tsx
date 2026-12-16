import { Bell, Check, Volume2, VolumeX, X } from "lucide-react";
import { useEffect, useState } from "react";

import type { RiskLevel } from "../../api/types";
import { Badge, Button } from "../../ui";
import { playWorkerAlertTone, vibrateWorker } from "../feedback";

export const ALERT_REPEAT_INTERVAL_MS = 4000;

export interface ActiveOverlayItem {
  id: string;
  source: "alert" | "broadcast";
  severity: RiskLevel;
  title: string;
  message: string;
  requiresAck: boolean;
}

interface AlertOverlayProps {
  item: ActiveOverlayItem | null;
  vibrationPatterns: Record<string, number[]>;
  onAcknowledge: (item: ActiveOverlayItem) => void;
  onDismiss: (item: ActiveOverlayItem) => void;
}

export function AlertOverlay({
  item,
  vibrationPatterns,
  onAcknowledge,
  onDismiss,
}: AlertOverlayProps) {
  const [muted, setMuted] = useState(false);

  useEffect(() => {
    if (!item) {
      return;
    }
    const pattern = vibrationPatterns[item.severity] ?? [200];
    const fire = () => {
      playWorkerAlertTone(item.severity, muted);
      if (item.severity === "HIGH" || item.severity === "CRITICAL" || item.requiresAck) {
        vibrateWorker(pattern);
      }
    };
    fire();

    if (item.severity !== "CRITICAL" && !item.requiresAck) {
      return;
    }
    const timer = window.setInterval(fire, ALERT_REPEAT_INTERVAL_MS);
    return () => window.clearInterval(timer);
  }, [item, muted, vibrationPatterns]);

  if (!item) {
    return null;
  }

  if (item.severity === "CRITICAL" || item.requiresAck) {
    return (
      <div
        role="alertdialog"
        aria-modal="true"
        className="fixed inset-0 z-40 flex flex-col items-center justify-center bg-red-950/95 p-6 text-center text-white"
      >
        <Bell className="mb-3 h-14 w-14 text-red-300" />
        <Badge variant="level" level={item.severity}>
          {item.severity}
        </Badge>
        <h2 className="mt-3 text-xl font-bold">{item.title}</h2>
        <p className="mt-2 max-w-xs text-sm text-red-100">{item.message}</p>

        <div className="mt-6 flex w-full max-w-xs flex-col gap-3">
          <Button
            variant="primary"
            className="min-h-[52px] w-full justify-center bg-white !text-slate-950 hover:bg-slate-200"
            onClick={() => onAcknowledge(item)}
          >
            <Check className="h-5 w-5" />
            <span>Acknowledge</span>
          </Button>
          <Button
            variant="secondary"
            className="min-h-[44px] w-full justify-center"
            onClick={() => setMuted((m) => !m)}
          >
            {muted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
            <span>{muted ? "Unmute alarm" : "Mute alarm"}</span>
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div
      role="alert"
      className="fixed top-2 left-2 right-2 z-40 mx-auto max-w-md rounded-panel border border-amber-500/50 bg-slate-900/95 p-3 shadow-panel"
    >
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <Badge variant="level" level={item.severity}>
              {item.severity}
            </Badge>
            <span className="text-xs font-semibold text-text-primary">{item.title}</span>
          </div>
          <p className="mt-1 text-xs text-text-secondary">{item.message}</p>
        </div>
        <button
          type="button"
          aria-label="Dismiss alert"
          onClick={() => onDismiss(item)}
          className="rounded p-1 text-text-muted hover:text-text-primary"
        >
          <X className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
}
