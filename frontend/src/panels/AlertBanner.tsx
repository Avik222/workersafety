import { AlertOctagon, Check, Volume2, VolumeX, X } from "lucide-react";

import type { Incident } from "../api/types";
import { LEVEL_STYLES } from "../lib/levels";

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
        <button
          type="button"
          onClick={onToggleMute}
          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900/90 px-2.5 py-1 text-xs text-slate-300 hover:border-cyan-500/60 hover:text-white"
        >
          {muted ? (
            <VolumeX className="h-3.5 w-3.5 text-slate-400" />
          ) : (
            <Volume2 className="h-3.5 w-3.5 text-cyan-400" />
          )}
          <span>Buzzer and vibration (simulated wearable alert): {muted ? "Muted" : "On"}</span>
        </button>
      </div>
    );
  }

  const style = LEVEL_STYLES[incident.severity];
  const isCritical = incident.severity === "CRITICAL";

  return (
    <div
      role="alert"
      className={`flex flex-wrap items-center justify-between gap-2 rounded-xl border px-3 py-2 shadow-lg ${style.bgClass} ${style.borderClass} ${style.textClass} ${
        isCritical ? "animate-critical-pulse" : ""
      }`}
    >
      <div className="flex items-center gap-2 min-w-0">
        <AlertOctagon className="h-4 w-4 shrink-0" />
        <span className="rounded border border-current/40 px-1.5 py-0.5 text-[10px] font-mono font-bold">
          {incident.severity}
        </span>
        <span className="truncate text-xs font-medium">{incident.message}</span>
      </div>

      <div className="flex items-center gap-1.5">
        <button
          type="button"
          onClick={onToggleMute}
          title="Buzzer and vibration (simulated wearable alert)"
          className="inline-flex items-center gap-1 rounded border border-current/30 bg-slate-950/50 px-2 py-1 text-[11px] hover:bg-slate-950/80"
        >
          {muted ? <VolumeX className="h-3.5 w-3.5" /> : <Volume2 className="h-3.5 w-3.5" />}
          <span>{muted ? "Muted" : "Buzzer On"}</span>
        </button>

        <button
          type="button"
          onClick={() => onAcknowledge(incident.id)}
          className="inline-flex items-center gap-1 rounded border border-emerald-400/60 bg-emerald-950/80 px-2.5 py-1 text-[11px] font-semibold text-emerald-100 hover:bg-emerald-900"
        >
          <Check className="h-3.5 w-3.5" />
          <span>Acknowledge</span>
        </button>

        <button
          type="button"
          aria-label="Dismiss alert"
          onClick={() => onDismiss(incident.id)}
          className="rounded border border-current/30 p-1 hover:bg-slate-950/60"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>
    </div>
  );
}
