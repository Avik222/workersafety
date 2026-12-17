import { ChevronLeft, ChevronRight, Presentation, X } from "lucide-react";
import { useEffect, useState } from "react";

import { applyScenario } from "../api/client";
import { Button } from "../ui";

export type DemoTabId = "twin" | "scanner" | "analytics";

interface DemoStep {
  title: string;
  tab: DemoTabId;
  scenario?: string;
  talkingPoints: string;
}

const DEMO_STEPS: DemoStep[] = [
  {
    title: "1. Problem & 3D Digital Twin",
    tab: "twin",
    scenario: "all_clear",
    talkingPoints:
      "Software-only 3D Digital Twin of a construction site. Workers wear simulated helmet/wristband sensors; 3 danger zones (Crane, Scaffold, Gas Pit) are monitored in real time.",
  },
  {
    title: "2. Gas Leak & Zone Breach (HIGH)",
    tab: "twin",
    scenario: "gas_leak",
    talkingPoints:
      "Gas spikes to 85 ppm and Worker #042 enters the Excavation Pit with elevated heart rate -> Risk hits 63 (HIGH), MQTT alert fires, and Incident Feed logs it.",
  },
  {
    title: "3. Worker Fall & SOS (CRITICAL)",
    tab: "twin",
    scenario: "worker_fall",
    talkingPoints:
      "Worker #033 falls at the scaffold edge -> Risk jumps to 90 (CRITICAL), AlertBanner + Web Audio buzzer fire. Click Acknowledge to record response latency.",
  },
  {
    title: "4. AI Vision PPE & Danger-Zone Scanner",
    tab: "scanner",
    talkingPoints:
      "Switch to Video mode and select a Sample Site Feed (or upload a clip). Two-stage YOLOv8s + YOLO11-PPE + HSV hi-vis heuristic tracks workers, PPE, and danger-zone dwell.",
  },
  {
    title: "5. Worker Phone App (QR Pairing)",
    tab: "twin",
    scenario: "all_clear",
    talkingPoints:
      "Open Phones -> Pair a phone to show the QR code, or open /worker.html. Workers can check in on the mini-map, run PPE selfie checks, simulate falls, and hold SOS.",
  },
  {
    title: "6. Analytics, Architecture & Benchmarks",
    tab: "analytics",
    talkingPoints:
      "Live 4-layer architecture diagram (Sensing -> Edge MQTT -> AI/CV & Risk -> Action), incident charts, runtime p50/p95 latencies, and honest model benchmarks.",
  },
];

interface DemoModeOverlayProps {
  active: boolean;
  onClose: () => void;
  onSelectTab: (tab: DemoTabId) => void;
}

export function DemoModeOverlay({
  active,
  onClose,
  onSelectTab,
}: DemoModeOverlayProps) {
  const [stepIdx, setStepIdx] = useState(0);

  useEffect(() => {
    if (!active) {
      return;
    }
    const step = DEMO_STEPS[stepIdx];
    onSelectTab(step.tab);
    if (step.scenario) {
      void applyScenario(step.scenario).catch(() => {});
    }
  }, [active, onSelectTab, stepIdx]);

  useEffect(() => {
    if (!active) {
      return;
    }
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA")) {
        return;
      }
      if (e.key === "ArrowRight" || e.key === " ") {
        e.preventDefault();
        setStepIdx((i) => Math.min(DEMO_STEPS.length - 1, i + 1));
      } else if (e.key === "ArrowLeft") {
        e.preventDefault();
        setStepIdx((i) => Math.max(0, i - 1));
      } else if (e.key === "Escape") {
        onClose();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [active, onClose]);

  if (!active) {
    return null;
  }

  const step = DEMO_STEPS[stepIdx];

  return (
    <div className="fixed bottom-4 left-1/2 z-50 w-[92vw] max-w-xl -translate-x-1/2 rounded-panel border border-accent/60 bg-slate-900/95 p-3 shadow-panel backdrop-blur-md">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Presentation className="h-4 w-4 text-accent" />
          <span className="text-xs font-bold text-text-primary">{step.title}</span>
        </div>
        <div className="flex items-center gap-2">
          <span className="font-mono text-[11px] text-text-muted">
            {stepIdx + 1} / {DEMO_STEPS.length}
          </span>
          <button
            type="button"
            aria-label="Exit demo mode"
            onClick={onClose}
            className="rounded p-1 text-text-muted hover:text-text-primary"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </div>

      <p className="mt-1.5 text-xs text-text-secondary">{step.talkingPoints}</p>

      <div className="mt-2.5 flex items-center justify-between gap-2">
        <span className="text-[11px] text-text-muted">
          Keys: Space / → Next · ← Prev · Esc Exit
        </span>
        <div className="flex items-center gap-1.5">
          <Button
            variant="secondary"
            size="sm"
            disabled={stepIdx === 0}
            onClick={() => setStepIdx((i) => Math.max(0, i - 1))}
          >
            <ChevronLeft className="h-3.5 w-3.5" />
            <span>Prev</span>
          </Button>
          <Button
            variant="primary"
            size="sm"
            disabled={stepIdx === DEMO_STEPS.length - 1}
            onClick={() =>
              setStepIdx((i) => Math.min(DEMO_STEPS.length - 1, i + 1))
            }
          >
            <span>Next</span>
            <ChevronRight className="h-3.5 w-3.5" />
          </Button>
        </div>
      </div>
    </div>
  );
}
