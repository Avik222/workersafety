import { CheckCircle2, ShieldAlert, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";

import { Button } from "../../ui";
import { vibrateWorker } from "../feedback";
import type { SosFlowState } from "../sosFlow";

interface SosButtonProps {
  holdMs: number;
  onHoldStart: () => void;
  onHoldCancel: () => void;
  onHoldComplete: () => void;
}

export function SosButton({
  holdMs,
  onHoldStart,
  onHoldCancel,
  onHoldComplete,
}: SosButtonProps) {
  const [progress, setProgress] = useState(0);
  const timerRef = useRef<number | null>(null);
  const startRef = useRef<number>(0);

  const stopHold = (completed: boolean) => {
    if (timerRef.current !== null) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    setProgress(0);
    if (!completed) {
      onHoldCancel();
    }
  };

  useEffect(() => {
    return () => {
      if (timerRef.current !== null) {
        window.clearInterval(timerRef.current);
      }
    };
  }, []);

  const beginHold = () => {
    if (timerRef.current !== null) {
      return;
    }
    onHoldStart();
    startRef.current = Date.now();
    vibrateWorker(40);
    timerRef.current = window.setInterval(() => {
      const elapsed = Date.now() - startRef.current;
      const pct = Math.min(1, elapsed / Math.max(200, holdMs));
      setProgress(pct);
      if (pct >= 1) {
        stopHold(true);
        vibrateWorker([200, 100, 200]);
        onHoldComplete();
      }
    }, 50);
  };

  const radius = 26;
  const circumference = 2 * Math.PI * radius;
  const dashOffset = circumference * (1 - progress);

  return (
    <button
      type="button"
      aria-label="Hold for SOS emergency"
      onPointerDown={beginHold}
      onPointerUp={() => stopHold(false)}
      onPointerLeave={() => stopHold(false)}
      onPointerCancel={() => stopHold(false)}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          onHoldStart();
          onHoldComplete();
        }
      }}
      className="fixed bottom-20 right-4 z-30 flex h-16 w-16 select-none items-center justify-center rounded-full bg-red-600 text-white shadow-lg active:scale-95"
    >
      <svg className="absolute inset-0 h-full w-full -rotate-90" viewBox="0 0 64 64">
        <circle
          cx="32"
          cy="32"
          r={radius}
          fill="none"
          stroke="rgba(255,255,255,0.25)"
          strokeWidth="4"
        />
        <circle
          cx="32"
          cy="32"
          r={radius}
          fill="none"
          stroke="#ffffff"
          strokeWidth="4"
          strokeDasharray={circumference}
          strokeDashoffset={dashOffset}
        />
      </svg>
      <ShieldAlert className="relative h-6 w-6" />
    </button>
  );
}

interface SosOverlayProps {
  state: SosFlowState;
  offline: boolean;
  onCancelSos: () => void;
  onDismiss: () => void;
}

export function SosOverlay({
  state,
  offline,
  onCancelSos,
  onDismiss,
}: SosOverlayProps) {
  if (
    state.phase !== "sent_cancellable" &&
    state.phase !== "waiting" &&
    state.phase !== "acknowledged"
  ) {
    return null;
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="SOS status"
      className="fixed inset-0 z-50 flex flex-col items-center justify-center bg-red-950/95 p-6 text-center text-white"
    >
      {state.phase === "sent_cancellable" && (
        <>
          <ShieldAlert className="mb-3 h-16 w-16 text-red-300" />
          <h2 className="text-2xl font-bold">SOS Sent</h2>
          <p className="mt-2 text-sm text-red-100">
            {offline
              ? "Offline: SOS queued and will send when online."
              : "Emergency alert dispatched to supervisor."}
          </p>
          <Button
            variant="secondary"
            className="mt-6 min-h-[52px] w-full max-w-xs justify-center text-base"
            onClick={onCancelSos}
          >
            <X className="h-5 w-5" />
            <span>Cancel SOS ({state.cancelSecondsLeft}s)</span>
          </Button>
        </>
      )}

      {state.phase === "waiting" && (
        <>
          <ShieldAlert className="mb-3 h-14 w-14 text-amber-300" />
          <h2 className="text-2xl font-bold">Waiting for Supervisor</h2>
          <p className="mt-2 max-w-xs text-sm text-red-100">
            {offline
              ? "Offline: SOS queued and will send when online."
              : "Your SOS is active. Stay where you are if safe."}
          </p>
          <Button
            variant="secondary"
            className="mt-6 min-h-[48px]"
            onClick={onDismiss}
          >
            Hide
          </Button>
        </>
      )}

      {state.phase === "acknowledged" && (
        <>
          <CheckCircle2 className="mb-3 h-14 w-14 text-emerald-300" />
          <h2 className="text-2xl font-bold">Help is on the way</h2>
          <p className="mt-2 text-sm text-emerald-100">
            Supervisor acknowledged at{" "}
            {state.acknowledgedAt
              ? new Date(state.acknowledgedAt).toLocaleTimeString()
              : "just now"}
            .
          </p>
          <Button
            variant="primary"
            className="mt-6 min-h-[48px]"
            onClick={onDismiss}
          >
            Done
          </Button>
        </>
      )}
    </div>
  );
}
