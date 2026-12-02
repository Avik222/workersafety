import {
  AlertOctagon,
  AlertTriangle,
  CheckCircle2,
  HelpCircle,
  ShieldAlert,
  Users,
  XCircle,
} from "lucide-react";

import type { PpeEvidence, PpeStatus, ScanResult, Violation } from "../api/types";
import { LEVEL_STYLES } from "../lib/levels";
import { Badge, EmptyState, Panel, PanelHeader, Stat } from "../ui";

interface ResultsPanelProps {
  result: ScanResult | null;
  error: string | null;
  selectedPersonId: number | null;
  onSelectPerson: (personId: number | null) => void;
  logIncidentsRequested: boolean;
}

function formatEvidenceText(
  status: PpeStatus,
  evidence?: PpeEvidence
): string {
  if (status === "unknown" || !evidence || evidence === "none") return status;
  if (evidence === "color_heuristic") return `${status} (colour check)`;
  if (evidence === "inferred_absence") return `${status} (inferred)`;
  return `${status} (detected)`;
}

function PpeStatusBadge({
  status,
  evidence,
}: {
  status: PpeStatus;
  evidence?: PpeEvidence;
}) {
  const label = formatEvidenceText(status, evidence);
  if (status === "worn") {
    return (
      <span className="inline-flex items-center gap-1 text-level-low-fg">
        <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
        <span>{label}</span>
      </span>
    );
  }
  if (status === "missing") {
    return (
      <span className="inline-flex items-center gap-1 text-level-critical-fg">
        <XCircle className="h-3.5 w-3.5 shrink-0" />
        <span>{label}</span>
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 text-text-muted">
      <HelpCircle className="h-3.5 w-3.5 shrink-0" />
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
      <Panel className="border-level-critical/60 bg-level-critical-bg">
        <PanelHeader
          title="Scan Error"
          icon={<AlertOctagon className="h-4 w-4 text-level-critical-fg" />}
        />
        <p className="font-mono text-body text-level-critical-fg leading-relaxed">
          {error}
        </p>
      </Panel>
    );
  }

  if (!result) {
    return (
      <Panel>
        <EmptyState
          title="Ready to scan"
          description="Upload an image, optionally draw danger zones, and click Run scan to inspect PPE and zone compliance."
        />
      </Panel>
    );
  }

  const sceneStyle = LEVEL_STYLES[result.scene.level];
  const inZoneCount = result.persons.filter((p) => p.zone_ids.length > 0).length;
  const zoneNames = new Map(result.zones.map((z) => [z.id, z.name]));

  return (
    <div className="space-y-3">
      <Panel>
        <PanelHeader
          title="Scene risk score"
          actions={
            <Badge variant="level" level={result.scene.level}>
              {result.scene.score} ({result.scene.level})
            </Badge>
          }
        />

        <div className="h-2.5 w-full overflow-hidden rounded-full bg-surface-0">
          <div
            style={{
              width: `${Math.max(4, Math.min(100, result.scene.score))}%`,
              backgroundColor: sceneStyle.hex,
            }}
            className="h-full transition-all"
          />
        </div>

        <div className="mt-2.5 grid grid-cols-3 gap-2">
          <Stat label="Persons" value={result.scene.person_count} />
          <Stat label="Violations" value={result.scene.violation_count} />
          <Stat label="In zone" value={inZoneCount} />
        </div>

        <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-label font-mono text-text-muted">
          <span>Inference: {result.inference_ms.toFixed(1)} ms</span>
          <span>
            Image: {result.image.width} x {result.image.height}
          </span>
        </div>

        {result.timings && (
          <div className="mt-1 flex flex-wrap gap-2 text-label font-mono text-text-muted">
            <span>person: {result.timings.person_ms.toFixed(0)}ms</span>
            <span>ppe: {result.timings.ppe_ms.toFixed(0)}ms</span>
            <span>post: {result.timings.post_ms.toFixed(0)}ms</span>
          </div>
        )}

        {logIncidentsRequested && (
          <div className="mt-2">
            <Badge variant="accent">
              Logged incidents: {result.logged_incidents}
            </Badge>
          </div>
        )}
      </Panel>

      {result.persons.length === 0 ? (
        <Panel>
          <EmptyState
            icon={<Users className="h-5 w-5" />}
            title="No people found"
            description="Try lowering confidence or a clearer photo."
          />
        </Panel>
      ) : (
        <Panel>
          <PanelHeader title="Detected persons" />
          <div className="overflow-x-auto">
            <table className="w-full min-w-[300px] text-left text-label font-mono">
              <thead>
                <tr className="border-b border-border-subtle text-text-muted">
                  <th className="py-1.5 pr-2">ID</th>
                  <th className="py-1.5 pr-2">Helmet</th>
                  <th className="py-1.5 pr-2">Vest</th>
                  <th className="py-1.5 pr-2">Zone</th>
                  <th className="py-1.5 text-right">Risk</th>
                </tr>
              </thead>
              <tbody>
                {result.persons.map((p) => {
                  const isSelected = selectedPersonId === p.id;
                  return (
                    <tr
                      key={p.id}
                      onClick={() => onSelectPerson(isSelected ? null : p.id)}
                      className={`cursor-pointer border-b border-border-subtle/60 transition ${
                        isSelected ? "bg-accent-strong/20" : "hover:bg-surface-2/60"
                      }`}
                    >
                      <td className="py-1.5 pr-2 text-text-primary">#{p.id + 1}</td>
                      <td className="py-1.5 pr-2">
                        <PpeStatusBadge
                          status={p.helmet}
                          evidence={p.helmet_evidence}
                        />
                      </td>
                      <td className="py-1.5 pr-2">
                        <PpeStatusBadge
                          status={p.vest}
                          evidence={p.vest_evidence}
                        />
                      </td>
                      <td className="py-1.5 pr-2 text-text-secondary">
                        {p.zone_ids.length > 0 ? p.zone_ids.length : "—"}
                      </td>
                      <td className="py-1.5 text-right">
                        <Badge variant="level" level={p.risk.level}>
                          {p.risk.score} {p.risk.level}
                        </Badge>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <div className="mt-2 flex flex-wrap gap-3 text-label font-mono text-text-muted">
            <span className="inline-flex items-center gap-1.5">
              <span className="inline-block w-4 border-t-2 border-level-low" />
              Solid box: detected
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="inline-block w-4 border-t-2 border-dashed border-level-moderate" />
              Dashed box: colour check / inferred
            </span>
          </div>
        </Panel>
      )}

      {result.violations.length > 0 && (
        <Panel>
          <PanelHeader
            title={`Violations (${result.violations.length})`}
            icon={<ShieldAlert className="h-3.5 w-3.5 text-level-critical" />}
          />
          <ul className="space-y-1.5 text-body text-level-critical-fg">
            {result.violations.map((v, idx) => (
              <li
                key={idx}
                className="flex items-center justify-between gap-2 rounded-control border border-level-critical/40 bg-level-critical-bg/60 px-2.5 py-1.5"
              >
                <span>{formatViolationText(v, zoneNames)}</span>
                <span className="font-mono text-label shrink-0">
                  {(v.confidence * 100).toFixed(0)}%
                </span>
              </li>
            ))}
          </ul>
          <div className="mt-2 flex flex-wrap gap-3 text-label font-mono text-text-muted">
            <span className="inline-flex items-center gap-1.5">
              <span className="inline-block w-4 border-t-2 border-level-low" />
              Solid box: detected
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="inline-block w-4 border-t-2 border-dashed border-level-moderate" />
              Dashed box: colour check / inferred
            </span>
          </div>
        </Panel>
      )}

      {result.zones.length > 0 && (
        <Panel>
          <PanelHeader
            title="Zone summary"
            icon={<AlertTriangle className="h-3.5 w-3.5 text-level-moderate" />}
          />
          <div className="space-y-1.5 text-body">
            {result.zones.map((z) => (
              <div
                key={z.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-control border border-border-subtle bg-surface-2/70 px-2.5 py-1.5"
              >
                <span className="text-text-primary">{z.name}</span>
                <div className="flex items-center gap-2 font-mono text-label">
                  <span className="text-text-muted">
                    {z.person_ids.length} inside
                  </span>
                  <Badge variant="level" level={z.risk.level}>
                    {z.risk.score} {z.risk.level}
                  </Badge>
                </div>
              </div>
            ))}
          </div>
          <div className="mt-2 flex flex-wrap gap-3 text-label font-mono text-text-muted">
            <span className="inline-flex items-center gap-1.5">
              <span className="inline-block w-4 border-t-2 border-level-low" />
              Solid box: detected
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="inline-block w-4 border-t-2 border-dashed border-level-moderate" />
              Dashed box: colour check / inferred
            </span>
          </div>
        </Panel>
      )}
    </div>
  );
}
