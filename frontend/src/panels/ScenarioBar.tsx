import { useState } from "react";
import { Play } from "lucide-react";

import { applyScenario } from "../api/client";
import type { ScenarioSummary } from "../api/types";
import { CollapsiblePanel, Toggle } from "../ui";

interface ScenarioBarProps {
  scenarios: ScenarioSummary[];
  activeScenario: string | null;
  collapsible?: boolean;
  defaultOpen?: boolean;
}

export function ScenarioBar({
  scenarios,
  activeScenario,
  collapsible = false,
  defaultOpen = true,
}: ScenarioBarProps) {
  const [pendingName, setPendingName] = useState<string | null>(null);

  const handleApply = async (name: string) => {
    if (pendingName !== null) return;
    setPendingName(name);
    try {
      await applyScenario(name);
    } catch {
      return;
    } finally {
      setPendingName(null);
    }
  };

  return (
    <CollapsiblePanel
      title="Simulated scenarios"
      icon={<Play className="h-3.5 w-3.5 text-level-moderate" />}
      collapsible={collapsible}
      defaultOpen={defaultOpen}
    >
      <div className="grid grid-cols-2 gap-1.5">
        {scenarios.map((scenario) => {
          const isActive = activeScenario === scenario.name;
          const isLoading = pendingName === scenario.name;
          return (
            <Toggle
              key={scenario.name}
              pressed={isActive}
              title={scenario.description}
              onToggle={() => void handleApply(scenario.name)}
              className="justify-start text-left"
            >
              <span className="truncate">
                {isLoading ? "Applying..." : scenario.label}
              </span>
            </Toggle>
          );
        })}
      </div>
    </CollapsiblePanel>
  );
}
