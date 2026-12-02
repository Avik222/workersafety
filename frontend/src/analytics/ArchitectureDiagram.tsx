import { ArrowDown, ArrowRight } from "lucide-react";

import type { Architecture } from "../api/types";
import { Badge, Panel, PanelHeader } from "../ui";

interface ArchitectureDiagramProps {
  architecture: Architecture;
}

const METHODOLOGY_STEPS = ["Capture", "Transmit", "Analyse", "Respond"];

export function ArchitectureDiagram({ architecture }: ArchitectureDiagramProps) {
  const { layers, flows, live } = architecture;
  const dotDurationSec =
    live.messages_per_sec > 0
      ? Math.max(0.6, Math.min(3.5, 4.0 / live.messages_per_sec))
      : 3.5;

  return (
    <Panel className="p-4">
      <PanelHeader
        title="System Architecture Pipeline"
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="accent">Messages: {live.messages_total}</Badge>
            <Badge variant="status" tone="ok">
              Rate: {live.messages_per_sec.toFixed(1)} msg/s
            </Badge>
            <Badge variant="status" tone="warn">
              Incidents: {live.incidents_total}
            </Badge>
          </div>
        }
      />

      <p className="mb-4 text-body font-mono text-text-muted">
        Capture → Transmit → Analyse → Respond (in-process simulated sensing &amp; MQTT bus)
      </p>

      <div className="flex flex-col lg:flex-row lg:items-stretch gap-3">
        {layers.map((layer, idx) => {
          const isSimulated = layer.status === "simulated";
          const stepLabel = METHODOLOGY_STEPS[idx] ?? layer.title;
          const nextFlow = flows[idx];

          return (
            <div
              key={layer.id}
              className="flex flex-col lg:flex-row lg:items-center lg:flex-1 min-w-0 gap-2"
            >
              <div
                className={`flex-1 min-w-0 rounded-panel border p-3.5 bg-surface-0/85 ${
                  isSimulated ? "border-level-moderate/60" : "border-accent/60"
                }`}
              >
                <div className="mb-1 text-label font-mono font-bold uppercase tracking-wider text-accent">
                  {stepLabel}
                </div>

                <div className="mb-2.5 flex flex-wrap items-start justify-between gap-2">
                  <h3 className="text-sm font-bold text-text-primary leading-snug break-words">
                    {layer.title}
                  </h3>
                  <Badge
                    variant="status"
                    tone={isSimulated ? "warn" : "ok"}
                    className="shrink-0"
                  >
                    {layer.status.toUpperCase()}
                  </Badge>
                </div>

                <ul className="space-y-1.5">
                  {layer.nodes.map((node) => (
                    <li
                      key={node}
                      className="rounded-control border border-border-subtle bg-surface-2/85 px-2.5 py-1.5 text-body text-text-secondary leading-snug break-words"
                    >
                      {node}
                    </li>
                  ))}
                </ul>
              </div>

              {nextFlow && (
                <div className="flex flex-col items-center justify-center shrink-0 py-1 lg:px-1">
                  <span className="mb-1 rounded-full border border-accent/40 bg-surface-2 px-2 py-0.5 text-label font-mono text-accent whitespace-nowrap">
                    {nextFlow.label}
                  </span>

                  <div className="hidden lg:flex items-center w-14">
                    <div className="relative h-0.5 flex-1 bg-accent-strong overflow-hidden">
                      <span
                        style={{ "--flow-dur": `${dotDurationSec}s` } as React.CSSProperties}
                        className="animate-flow-dot absolute -top-1 left-0 h-2.5 w-2.5 rounded-full bg-accent"
                      />
                    </div>
                    <ArrowRight className="h-4 w-4 -ml-1 text-accent shrink-0" />
                  </div>

                  <div className="flex lg:hidden flex-col items-center">
                    <div className="h-4 w-0.5 bg-accent-strong" />
                    <ArrowDown className="h-4 w-4 -mt-1 text-accent" />
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </Panel>
  );
}
