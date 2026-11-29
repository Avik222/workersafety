import { Html } from "@react-three/drei";

import type { Worker } from "../api/types";
import { LEVEL_STYLES, formatBadge } from "../lib/levels";

interface RiskBadgeProps {
  worker: Worker;
  isSelected: boolean;
  onSelect: (workerId: string) => void;
}

export function RiskBadge({ worker, isSelected, onSelect }: RiskBadgeProps) {
  const style = LEVEL_STYLES[worker.risk.level];
  const isCritical = worker.risk.level === "CRITICAL";
  const text = formatBadge(worker);

  return (
    <Html position={[0, 2.5, 0]} center style={{ pointerEvents: "none" }}>
      <div className="flex flex-col items-center gap-0.5 pointer-events-none">
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onSelect(worker.id);
          }}
          className={`pointer-events-auto cursor-pointer whitespace-nowrap rounded border px-2 py-0.5 text-[11px] font-mono font-semibold shadow transition-transform ${style.bgClass} ${style.borderClass} ${style.textClass} ${
            isCritical ? "animate-critical-pulse" : ""
          } ${isSelected ? "ring-2 ring-cyan-300 scale-105" : ""}`}
        >
          {text}
        </button>
        {(worker.sensors.sos_pressed || worker.sensors.fall_detected) && (
          <div className="flex items-center gap-1 pointer-events-none">
            {worker.sensors.fall_detected && (
              <span className="rounded bg-red-600 px-1.5 py-0.2 text-[9px] font-mono font-bold text-white shadow">
                FALL
              </span>
            )}
            {worker.sensors.sos_pressed && (
              <span className="rounded bg-rose-600 px-1.5 py-0.2 text-[9px] font-mono font-bold text-white shadow animate-pulse">
                SOS
              </span>
            )}
          </div>
        )}
      </div>
    </Html>
  );
}
