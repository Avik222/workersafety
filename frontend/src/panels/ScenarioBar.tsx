import { useState } from "react";
import { Play } from "lucide-react";

import { applyScenario } from "../api/client";
import type { ScenarioSummary } from "../api/types";

interface ScenarioBarProps {
  scenarios: ScenarioSummary[];
  activeScenario: string | null;
}

export function ScenarioBar({ scenarios, activeScenario }: ScenarioBarProps) {
  const [pendingName, setPendingName] = useState<string | null>(null);

  const handleApply = async (name: string) => {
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
    <section className="rounded-xl border border-slate-800 bg-slate-900/80 p-3">
      <div className="mb-2 flex items-center gap-1.5">
        <Play className="h-3.5 w-3.5 text-amber-400" />
        <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-200">
          Simulated scenarios
        </h2>
      </div>
      <div className="grid grid-cols-2 gap-1.5">
        {scenarios.map((scenario) => {
          const isActive = activeScenario === scenario.name;
          const isLoading = pendingName === scenario.name;
          return (
            <button
              key={scenario.name}
              type="button"
              title={scenario.description}
              disabled={pendingName !== null}
              onClick={() => void handleApply(scenario.name)}
              className={`rounded-lg border px-2.5 py-1.5 text-left text-xs font-medium transition ${
                isActive
                  ? "border-cyan-400 bg-cyan-500/20 text-cyan-100 shadow-sm shadow-cyan-500/20"
                  : "border-slate-700/80 bg-slate-800/80 text-slate-300 hover:border-slate-500 hover:text-white"
              } disabled:opacity-60`}
            >
              <div className="truncate">{isLoading ? "Applying..." : scenario.label}</div>
            </button>
          );
        })}
      </div>
    </section>
  );
}
