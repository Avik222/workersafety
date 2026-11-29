import { useEffect, useState } from "react";
import { RotateCcw, Sliders } from "lucide-react";

import { resetSite, setEnvironment } from "../api/client";
import type { Environment, PublicConfig } from "../api/types";
import { useDebouncedCallback } from "../lib/debounce";

interface EnvironmentPanelProps {
  config: PublicConfig;
  environment: Environment;
  onReset?: () => void;
}

type EnvKey = keyof Environment;

const ENV_FIELDS: Array<{ key: EnvKey; label: string }> = [
  { key: "gas_ppm", label: "Site Gas" },
  { key: "heat_c", label: "Ambient Heat" },
  { key: "noise_db", label: "Site Noise" },
];

export function EnvironmentPanel({
  config,
  environment,
  onReset,
}: EnvironmentPanelProps) {
  const [localEnv, setLocalEnv] = useState<Environment>(environment);
  const [activeKey, setActiveKey] = useState<EnvKey | null>(null);
  const [resetting, setResetting] = useState(false);

  const { schedule, cancel } = useDebouncedCallback((patch: Partial<Environment>) => {
    void setEnvironment(patch).catch(() => {});
  }, 150);

  useEffect(() => {
    if (activeKey === null) {
      setLocalEnv(environment);
    }
  }, [environment, activeKey]);

  const handleSliderChange = (key: EnvKey, value: number) => {
    setLocalEnv((prev) => ({ ...prev, [key]: value }));
    schedule({ [key]: value });
  };

  const handleReset = async () => {
    cancel();
    setActiveKey(null);
    setResetting(true);
    try {
      const state = await resetSite();
      setLocalEnv(state.environment);
      onReset?.();
    } catch {
      return;
    } finally {
      setResetting(false);
    }
  };

  return (
    <section className="rounded-xl border border-slate-800 bg-slate-900/80 p-3">
      <div className="mb-2.5 flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5">
          <Sliders className="h-3.5 w-3.5 text-cyan-400" />
          <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-200">
            Simulated site sensors
          </h2>
        </div>
        <button
          type="button"
          onClick={() => void handleReset()}
          disabled={resetting}
          className="inline-flex items-center gap-1 rounded border border-slate-700 bg-slate-800 px-2 py-0.5 text-[11px] font-medium text-slate-200 hover:border-cyan-500/60 hover:text-cyan-200 disabled:opacity-50"
        >
          <RotateCcw className="h-3 w-3" />
          <span>Reset</span>
        </button>
      </div>

      <div className="space-y-2.5">
        {ENV_FIELDS.map(({ key, label }) => {
          const range = config.sensor_ranges[key];
          const val = localEnv[key];
          return (
            <div key={key} className="space-y-1">
              <div className="flex items-center justify-between text-xs">
                <span className="text-slate-300">{label}</span>
                <span className="font-mono text-cyan-300">
                  {val.toFixed(range.step < 1 ? 1 : 0)} {range.unit}
                </span>
              </div>
              <input
                type="range"
                aria-label={label}
                min={range.min}
                max={range.max}
                step={range.step}
                value={val}
                onPointerDown={() => setActiveKey(key)}
                onPointerUp={() => setActiveKey(null)}
                onBlur={() => setActiveKey(null)}
                onChange={(e) => handleSliderChange(key, Number(e.target.value))}
                className="h-1.5 w-full cursor-pointer accent-cyan-400"
              />
              <div className="flex justify-between text-[10px] font-mono text-slate-500">
                <span>
                  {range.min} {range.unit}
                </span>
                <span>
                  {range.max} {range.unit}
                </span>
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}
