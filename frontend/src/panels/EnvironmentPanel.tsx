import { useEffect, useState } from "react";
import { RotateCcw, Sliders } from "lucide-react";

import { resetSite, setEnvironment } from "../api/client";
import type { Environment, PublicConfig } from "../api/types";
import { useDebouncedCallback } from "../lib/debounce";
import { Button, CollapsiblePanel, Field, Slider } from "../ui";

interface EnvironmentPanelProps {
  config: PublicConfig;
  environment: Environment;
  collapsible?: boolean;
  defaultOpen?: boolean;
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
  collapsible = false,
  defaultOpen = true,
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
    <CollapsiblePanel
      title="Simulated site sensors"
      icon={<Sliders className="h-3.5 w-3.5 text-accent" />}
      collapsible={collapsible}
      defaultOpen={defaultOpen}
      actions={
        <Button
          variant="secondary"
          size="sm"
          onClick={() => void handleReset()}
          disabled={resetting}
        >
          <RotateCcw className="h-3 w-3" />
          <span>Reset</span>
        </Button>
      }
    >
      <div className="space-y-3">
        {ENV_FIELDS.map(({ key, label }) => {
          const range = config.sensor_ranges[key];
          const val = localEnv[key];
          const inputId = `env-slider-${key}`;
          return (
            <Field
              key={key}
              label={label}
              htmlFor={inputId}
              valueText={`${val.toFixed(range.step < 1 ? 1 : 0)} ${range.unit}`}
            >
              <Slider
                id={inputId}
                aria-label={label}
                min={range.min}
                max={range.max}
                step={range.step}
                value={val}
                onPointerDown={() => setActiveKey(key)}
                onPointerUp={() => setActiveKey(null)}
                onBlur={() => setActiveKey(null)}
                onChange={(e) => handleSliderChange(key, Number(e.target.value))}
              />
              <div className="flex justify-between text-label font-mono text-text-muted">
                <span>
                  {range.min} {range.unit}
                </span>
                <span>
                  {range.max} {range.unit}
                </span>
              </div>
            </Field>
          );
        })}
      </div>
    </CollapsiblePanel>
  );
}
