import { LogOut, Smartphone } from "lucide-react";

import type { PublicConfig } from "../../api/types";
import { Button, Panel, PanelHeader, Slider, Toggle } from "../../ui";
import type { MobileConnectionStatus } from "../api/useMobileSocket";
import type { MotionTraceName } from "../motion/traces";
import type { OfflineQueueSnapshot } from "../queue";

interface MeScreenProps {
  config: PublicConfig;
  workerId: string;
  workerName: string;
  connectionStatus: MobileConnectionStatus;
  queue: OfflineQueueSnapshot;
  wakeLockEnabled: boolean;
  wakeLockSupported: boolean;
  simHeartRate: number;
  activeTrace: MotionTraceName | null;
  onToggleWakeLock: () => void;
  onChangeSimHeartRate: (hr: number) => void;
  onSimulateMotion: (trace: MotionTraceName) => void;
  onUnpair: () => void;
}

export function MeScreen({
  config,
  workerId,
  workerName,
  connectionStatus,
  queue,
  wakeLockEnabled,
  wakeLockSupported,
  simHeartRate,
  activeTrace,
  onToggleWakeLock,
  onChangeSimHeartRate,
  onSimulateMotion,
  onUnpair,
}: MeScreenProps) {
  const hrRange = config.sensor_ranges.heart_rate_bpm;

  return (
    <div className="space-y-3">
      <Panel>
        <PanelHeader title="Worker Session" />
        <div className="mt-2 space-y-1.5 text-xs text-text-secondary">
          <div>
            Worker: <span className="font-semibold text-text-primary">{workerName}</span>{" "}
            <span className="font-mono text-text-muted">(#{workerId})</span>
          </div>
          <div>
            Connection: <span className="font-mono text-text-primary">{connectionStatus}</span>
          </div>
          <div>
            Offline queue: <span className="font-mono text-text-primary">{queue.length}</span>{" "}
            item(s)
          </div>
          <div>
            App version: <span className="font-mono text-text-primary">{config.app.version}</span>
          </div>
        </div>

        <div className="mt-3 flex flex-wrap items-center gap-2">
          {wakeLockSupported && (
            <Toggle pressed={wakeLockEnabled} onToggle={onToggleWakeLock}>
              Keep screen awake
            </Toggle>
          )}
          <Button
            variant="danger"
            className="min-h-[48px] w-full justify-center"
            onClick={onUnpair}
          >
            <LogOut className="h-4 w-4" />
            <span>Unpair Phone</span>
          </Button>
        </div>
      </Panel>

      <Panel>
        <div className="flex items-start gap-2 text-xs text-text-secondary">
          <Smartphone className="mt-0.5 h-4 w-4 shrink-0 text-accent" />
          <div>
            <div className="font-semibold text-text-primary">Install to Home Screen</div>
            <p className="mt-0.5 text-text-muted">
              On Android Chrome or iOS Safari, open the browser menu and tap{" "}
              <span className="text-text-primary">Add to Home screen</span> for standalone mode.
            </p>
          </div>
        </div>
      </Panel>

      {config.mobile.motion_simulator_enabled && (
        <Panel>
          <PanelHeader title="Developer Simulator" />
          <div className="mt-2 space-y-2">
            <div className="flex justify-between text-xs text-text-secondary">
              <span>Simulated wristband heart rate</span>
              <span className="font-mono font-semibold text-accent">
                {Math.round(simHeartRate)} bpm
              </span>
            </div>
            <Slider
              value={simHeartRate}
              min={hrRange.min}
              max={hrRange.max}
              step={hrRange.step}
              onChange={(e) => onChangeSimHeartRate(Number(e.target.value))}
            />
            <div className="pt-2">
              <div className="mb-1.5 text-xs text-text-secondary">
                Simulated motion {activeTrace ? `(playing: ${activeTrace})` : ""}
              </div>
              <div className="grid grid-cols-2 gap-1.5">
                {(
                  [
                    { id: "walking", label: "Walk" },
                    { id: "sitting", label: "Sit down" },
                    { id: "jumping", label: "Jump" },
                    { id: "phone_drop", label: "Drop phone" },
                    { id: "fall", label: "Simulate fall" },
                    { id: "stumble", label: "Stumble" },
                  ] as const
                ).map((item) => (
                  <Button
                    key={item.id}
                    variant="secondary"
                    size="sm"
                    disabled={activeTrace !== null}
                    onClick={() => onSimulateMotion(item.id)}
                  >
                    {item.label}
                  </Button>
                ))}
              </div>
            </div>
          </div>
        </Panel>
      )}
    </div>
  );
}
