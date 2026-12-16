import { useEffect, useState } from "react";

import { Badge, Button, EmptyState, Field, Panel, PanelHeader, Skeleton, Slider, Stat, Toggle } from "../ui";

export function StyleguideView() {
  const [theme, setTheme] = useState<"dark" | "light">("dark");
  const [sliderVal, setSliderVal] = useState(42);
  const [toggled, setToggled] = useState(true);

  useEffect(() => {
    document.documentElement.setAttribute("data-theme", theme === "light" ? "light" : "");
    return () => {
      document.documentElement.removeAttribute("data-theme");
    };
  }, [theme]);

  return (
    <div className="mx-auto max-w-4xl space-y-6 p-6">
      <div className="flex items-center justify-between border-b border-border-subtle pb-4">
        <div>
          <h1 className="text-xl font-semibold text-text-primary">Design System Styleguide</h1>
          <p className="text-xs text-text-muted">
            Neutral graphite dark & warm light themes, amber accent, IBM Plex Sans & Mono, 4px grid.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button
            variant={theme === "dark" ? "primary" : "secondary"}
            onClick={() => setTheme("dark")}
          >
            Graphite Dark
          </Button>
          <Button
            variant={theme === "light" ? "primary" : "secondary"}
            onClick={() => setTheme("light")}
          >
            Warm Light
          </Button>
        </div>
      </div>

      <section className="space-y-2">
        <h2 className="text-sm font-semibold text-text-primary">Risk Levels (always with text label)</h2>
        <div className="flex flex-wrap gap-2">
          <Badge variant="level" level="LOW">LOW · Safe</Badge>
          <Badge variant="level" level="MODERATE">MODERATE · Caution</Badge>
          <Badge variant="level" level="HIGH">HIGH · Action Needed</Badge>
          <Badge variant="level" level="CRITICAL">CRITICAL · Immediate</Badge>
        </div>
      </section>

      <section className="space-y-2">
        <h2 className="text-sm font-semibold text-text-primary">Typography & Tabular Numbers</h2>
        <div className="grid grid-cols-1 gap-4 border border-border-subtle bg-surface-1 p-4 sm:grid-cols-3">
          <Stat label="Peak Risk Score" value="84" />
          <Stat label="Heart Rate" value="142 bpm" />
          <Stat label="Gas Reading" value="18.4 ppm" />
        </div>
      </section>

      <section className="space-y-2">
        <h2 className="text-sm font-semibold text-text-primary">Controls & Primitives</h2>
        <Panel>
          <PanelHeader title="Interactive Controls" />
          <div className="space-y-4 p-4">
            <div className="flex flex-wrap gap-2">
              <Button variant="primary">Primary Amber</Button>
              <Button variant="secondary">Secondary</Button>
              <Button variant="ghost">Ghost</Button>
            </div>
            <Field label="Threshold">
              <Slider min={0} max={100} value={sliderVal} onChange={(e) => setSliderVal(Number(e.target.value))} />
            </Field>
            <Toggle pressed={toggled} onToggle={() => setToggled((v) => !v)}>
              Enable audio alerts
            </Toggle>
            <Skeleton className="h-6 w-48" />
            <EmptyState title="No incidents" description="All workers are currently within safe thresholds." />
          </div>
        </Panel>
      </section>
    </div>
  );
}
