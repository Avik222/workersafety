import {
  AlertOctagon,
  AlertTriangle,
  CheckCircle2,
  HelpCircle,
  ShieldAlert,
  Users,
  XCircle,
} from "lucide-react";

import type { PpeStatus, ScanResult, Violation } from "../api/types";
import { LEVEL_STYLES } from "../lib/levels";

interface ResultsPanelProps {
  result: ScanResult | null;
  error: string | null;
  selectedPersonId: number | null;
  onSelectPerson: (personId: number | null) => void;
  logIncidentsRequested: boolean;
}

function PpeStatusBadge({ status }: { status: PpeStatus }) {
  if (status === "worn") {
    return (
      <span className="inline-flex items-center gap-1 text-emerald-300">
        <CheckCircle2 className="h-3.5 w-3.5" />
        <span>worn</span>
      </span>
    );
  }
  if (status === "missing") {
    return (
      <span className="inline-flex items-center gap-1 text-red-300">
        <XCircle className="h-3.5 w-3.5" />
        <span>missing</span>
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 text-slate-400">
      <HelpCircle className="h-3.5 w-3.5" />
      <span>unknown</span>
    </span>
  );
}

function formatViolationText(
  violation: Violation,
  zoneNames: Map<string, string>
): string {
  const label = `Person ${violation.person_id + 1}`;
  if (violation.type === "no_helmet") return `${label}: no helmet`;
  if (violation.type === "no_vest") return `${label}: no vest`;
  const zoneLabel = violation.zone_id
    ? zoneNames.get(violation.zone_id) ?? violation.zone_id
    : "danger zone";
  return `${label}: inside ${zoneLabel}`;
}

export function ResultsPanel({
  result,
  error,
  selectedPersonId,
  onSelectPerson,
  logIncidentsRequested,
}: ResultsPanelProps) {
  if (error) {
    return (
      <section className="rounded-xl border border-rose-500/50 bg-rose-950/40 p-4 text-xs text-rose-200">
        <div className="flex items-center gap-2 font-semibold">
          <AlertOctagon className="h-4 w-4 text-rose-400" />
          <span>Scan Error</span>
        </div>
        <p className="mt-1.5 font-mono leading-relaxed">{error}</p>
      </section>
    );
  }

  if (!result) {
    return (
      <section className="rounded-xl border border-slate-800 bg-slate-900/80 p-4 text-xs text-slate-400">
        Upload an image, optionally draw danger zones, and click <strong className="text-slate-200">Run scan</strong> to inspect PPE and zone compliance.
      </section>
    );
  }

  const sceneStyle = LEVEL_STYLES[result.scene.level];
  const inZoneCount = result.persons.filter((p) => p.zone_ids.length > 0).length;
  const zoneNames = new Map(result.zones.map((z) => [z.id, z.name]));

  return (
    <div className="space-y-3">
      <section className="rounded-xl border border-slate-800 bg-slate-900/80 p-3">
        <div className="flex items-center justify-between">
          <span className="text-xs font-semibold uppercase tracking-wider text-slate-200">
            Scene risk score
          </span>
          <span
            className={`rounded border px-2 py-0.5 text-xs font-mono font-bold ${sceneStyle.bgClass} ${sceneStyle.borderClass} ${sceneStyle.textClass}`}
          >
            {result.scene.score} ({result.scene.level})
          </span>
        </div>

        <div className="mt-2 h-2.5 w-full overflow-hidden rounded-full bg-slate-800">
          <div
            style={{
              width: `${Math.max(4, Math.min(100, result.scene.score))}%`,
              backgroundColor: sceneStyle.hex,
            }}
            className="h-full transition-all"
          />
        </div>

        <div className="mt-2.5 grid grid-cols-3 gap-2 text-center font-mono text-xs">
          <div className="rounded border border-slate-800 bg-slate-950/70 p-1.5">
            <div className="text-[10px] text-slate-400">Persons</div>
            <div className="font-semibold text-white">{result.scene.person_count}</div>
          </div>
          <div className="rounded border border-slate-800 bg-slate-950/70 p-1.5">
            <div className="text-[10px] text-slate-400">Violations</div>
            <div className="font-semibold text-rose-300">
              {result.scene.violation_count}
            </div>
          </div>
          <div className="rounded border border-slate-800 bg-slate-950/70 p-1.5">
            <div className="text-[10px] text-slate-400">In zone</div>
            <div className="font-semibold text-amber-300">{inZoneCount}</div>
          </div>
        </div>

        <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono text-slate-400">
          <span>Inference: {result.inference_ms.toFixed(1)} ms</span>
          <span>
            Image: {result.image.width} x {result.image.height}
          </span>
        </div>

        {logIncidentsRequested && (
          <div className="mt-2 rounded border border-cyan-500/30 bg-cyan-950/40 px-2 py-1 text-[11px] font-mono text-cyan-200">
            Logged incidents: {result.logged_incidents}
          </div>
        )}
      </section>

      {result.persons.length === 0 ? (
        <section className="rounded-xl border border-slate-800 bg-slate-900/80 p-4 text-center text-xs text-slate-300">
          <Users className="mx-auto mb-1.5 h-5 w-5 text-slate-500" />
          No people found. Try lowering confidence or a clearer photo.
        </section>
      ) : (
        <section className="rounded-xl border border-slate-800 bg-slate-900/80 p-3">
          <h3 className="mb-2 text-xs font-semibold uppercase tracking-wider text-slate-200">
            Detected persons
          </h3>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-[11px] font-mono">
              <thead>
                <tr className="border-b border-slate-800 text-slate-400">
                  <th className="py-1 pr-2">ID</th>
                  <th className="py-1 pr-2">Helmet</th>
                  <th className="py-1 pr-2">Vest</th>
                  <th className="py-1 pr-2">Zone</th>
                  <th className="py-1 text-right">Risk</th>
                </tr>
              </thead>
              <tbody>
                {result.persons.map((p) => {
                  const style = LEVEL_STYLES[p.risk.level];
                  const isSelected = selectedPersonId === p.id;
                  return (
                    <tr
                      key={p.id}
                      onClick={() => onSelectPerson(isSelected ? null : p.id)}
                      className={`cursor-pointer border-b border-slate-800/60 transition ${
                        isSelected ? "bg-cyan-500/15" : "hover:bg-slate-800/50"
                      }`}
                    >
                      <td className="py-1.5 pr-2 text-white">#{p.id + 1}</td>
                      <td className="py-1.5 pr-2">
                        <PpeStatusBadge status={p.helmet} />
                      </td>
                      <td className="py-1.5 pr-2">
                        <PpeStatusBadge status={p.vest} />
                      </td>
                      <td className="py-1.5 pr-2 text-slate-300">
                        {p.zone_ids.length > 0 ? p.zone_ids.length : "—"}
                      </td>
                      <td className="py-1.5 text-right">
                        <span
                          className={`rounded border px-1.5 py-0.2 text-[10px] ${style.bgClass} ${style.borderClass} ${style.textClass}`}
                        >
                          {p.risk.score} {p.risk.level}
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {result.violations.length > 0 && (
        <section className="rounded-xl border border-slate-800 bg-slate-900/80 p-3">
          <div className="mb-2 flex items-center gap-1.5">
            <ShieldAlert className="h-3.5 w-3.5 text-rose-400" />
            <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-200">
              Violations ({result.violations.length})
            </h3>
          </div>
          <ul className="space-y-1 text-xs text-rose-200">
            {result.violations.map((v, idx) => (
              <li
                key={idx}
                className="flex items-center justify-between rounded border border-rose-500/30 bg-rose-950/30 px-2 py-1"
              >
                <span>{formatViolationText(v, zoneNames)}</span>
                <span className="font-mono text-[10px] text-rose-300">
                  {(v.confidence * 100).toFixed(0)}%
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}

      {result.zones.length > 0 && (
        <section className="rounded-xl border border-slate-800 bg-slate-900/80 p-3">
          <div className="mb-2 flex items-center gap-1.5">
            <AlertTriangle className="h-3.5 w-3.5 text-amber-400" />
            <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-200">
              Zone summary
            </h3>
          </div>
          <div className="space-y-1.5 text-xs">
            {result.zones.map((z) => {
              const style = LEVEL_STYLES[z.risk.level];
              return (
                <div
                  key={z.id}
                  className="flex items-center justify-between rounded border border-slate-800 bg-slate-950/60 px-2.5 py-1.5"
                >
                  <span className="text-slate-200">{z.name}</span>
                  <div className="flex items-center gap-2 font-mono text-[11px]">
                    <span className="text-slate-400">
                      {z.person_ids.length} inside
                    </span>
                    <span
                      className={`rounded border px-1.5 py-0.2 text-[10px] ${style.bgClass} ${style.borderClass} ${style.textClass}`}
                    >
                      {z.risk.score} {z.risk.level}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}
    </div>
  );
}
