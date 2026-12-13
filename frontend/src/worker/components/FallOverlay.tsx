import { CheckCircle2, PhoneCall, ShieldAlert } from "lucide-react";

import { Button } from "../../ui";
import type { FallFlowState } from "../fallFlow";

interface FallOverlayProps {
  state: FallFlowState;
  offline: boolean;
  onImOk: () => void;
  onNeedHelp: () => void;
  onDismiss: () => void;
}

export function FallOverlay({
  state,
  offline,
  onImOk,
  onNeedHelp,
  onDismiss,
}: FallOverlayProps) {
  if (state.phase === "idle") {
    return null;
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Fall detected"
      className="fixed inset-0 z-50 flex flex-col items-center justify-center bg-red-950/95 p-6 text-center text-white"
    >
      {state.phase === "countdown" && (
        <>
          <ShieldAlert className="mb-3 h-16 w-16 text-red-300" />
          <h2 className="text-2xl font-bold">Fall Detected — Are you OK?</h2>
          <p className="mt-1 text-sm text-red-200">
            Supervisor will be notified automatically when countdown reaches 0.
          </p>
          <div className="my-6 flex h-28 w-28 items-center justify-center rounded-full border-4 border-red-300 bg-red-900/60 font-mono text-5xl font-bold">
            {state.secondsLeft}
          </div>
          <div className="flex w-full max-w-xs flex-col gap-3">
            <Button
              variant="primary"
              className="min-h-[56px] w-full justify-center bg-emerald-500 text-base font-bold text-slate-950 hover:bg-emerald-400"
              onClick={onImOk}
            >
              I'm OK
            </Button>
            <Button
              variant="danger"
              className="min-h-[56px] w-full justify-center text-base font-bold"
              onClick={onNeedHelp}
            >
              <PhoneCall className="h-5 w-5" />
              <span>I need help</span>
            </Button>
          </div>
        </>
      )}

      {state.phase === "notified" && (
        <>
          <PhoneCall className="mb-3 h-14 w-14 text-amber-300" />
          <h2 className="text-2xl font-bold">Supervisor Notified</h2>
          <p className="mt-2 max-w-xs text-sm text-red-100">
            {offline
              ? "Offline: alert queued and will send as soon as connection returns."
              : "Waiting for supervisor acknowledgement..."}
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
