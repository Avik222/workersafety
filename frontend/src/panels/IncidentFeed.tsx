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
import { LEVEL_STYLES } from "../lib/levels";

interface IncidentFeedProps {
  incidents: Incident[];
  onAcknowledge: (id: number) => Promise<void>;
  onClearAll: () => Promise<void>;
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
    <section className="flex h-80 flex-col rounded-xl border border-slate-800 bg-slate-900/80 p-3">
      <div className="mb-2 flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5">
          <Bell className="h-3.5 w-3.5 text-rose-400" />
          <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-200">
            Incident feed ({filtered.length})
          </h2>
        </div>

        {confirmClear ? (
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => void handleConfirmClear()}
              className="rounded border border-rose-500 bg-rose-600 px-2 py-0.5 text-[10px] font-semibold text-white hover:bg-rose-500"
            >
              Confirm clear
            </button>
            <button
              type="button"
              onClick={() => setConfirmClear(false)}
              className="rounded border border-slate-700 bg-slate-800 px-2 py-0.5 text-[10px] text-slate-300"
            >
              Cancel
            </button>
          </div>
        ) : (
          <button
            type="button"
            onClick={() => setConfirmClear(true)}
            disabled={incidents.length === 0}
            className="inline-flex items-center gap-1 rounded border border-slate-700 bg-slate-800 px-2 py-0.5 text-[11px] text-slate-200 hover:border-rose-500/60 disabled:opacity-40"
          >
            <Trash2 className="h-3 w-3" />
            <span>Clear all</span>
          </button>
        )}
      </div>

      <div className="mb-2 flex flex-wrap gap-1">
        {SEVERITY_FILTERS.map((sev) => (
          <button
            key={sev}
            type="button"
            onClick={() => setSeverityFilter(sev)}
            className={`rounded-full border px-2 py-0.5 text-[10px] font-mono transition ${
              severityFilter === sev
                ? "border-cyan-400 bg-cyan-500/20 text-cyan-200"
                : "border-slate-700 bg-slate-800/70 text-slate-400 hover:text-slate-200"
            }`}
          >
            {sev}
          </button>
        ))}
      </div>

      <div className="flex-1 space-y-1.5 overflow-y-auto pr-1">
        {filtered.length === 0 ? (
          <div className="flex h-full items-center justify-center text-xs text-slate-500">
            <AlertOctagon className="mr-1.5 h-3.5 w-3.5" />
            No incidents logged.
          </div>
        ) : (
          filtered.map((inc) => {
            const style = LEVEL_STYLES[inc.severity];
            return (
              <div
                key={inc.id}
                className={`rounded-lg border p-2 text-xs ${
                  inc.acknowledged
                    ? "border-slate-800 bg-slate-950/60 opacity-70"
                    : "border-slate-700 bg-slate-950/90"
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <IncidentTypeIcon type={inc.type} />
                    <span
                      className={`rounded border px-1.5 py-0.2 text-[10px] font-mono font-semibold ${style.bgClass} ${style.borderClass} ${style.textClass}`}
                    >
                      {inc.severity}
                    </span>
                    <span className="text-[10px] font-mono text-slate-400">
                      {formatRelativeTime(inc.ts)}
                    </span>
                    {inc.alert_latency_ms !== null && (
                      <span className="rounded bg-slate-800 px-1 py-0.2 text-[10px] font-mono text-cyan-300">
                        {inc.alert_latency_ms.toFixed(1)}ms
                      </span>
                    )}
                  </div>

                  {inc.acknowledged ? (
                    <span className="inline-flex items-center gap-0.5 text-[10px] font-mono text-emerald-400">
                      <Check className="h-3 w-3" />
                      Ack
                    </span>
                  ) : (
                    <button
                      type="button"
                      disabled={ackingId === inc.id}
                      onClick={() => void handleAck(inc.id)}
                      className="shrink-0 rounded border border-cyan-500/50 bg-cyan-950/60 px-1.5 py-0.5 text-[10px] font-medium text-cyan-200 hover:bg-cyan-900/60 disabled:opacity-50"
                    >
                      Acknowledge
                    </button>
                  )}
                </div>

                <p className="mt-1 text-slate-200 leading-snug">{inc.message}</p>
              </div>
            );
          })
        )}
      </div>
    </section>
  );
}
