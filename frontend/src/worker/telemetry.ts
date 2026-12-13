import { useEffect, useRef } from "react";

import { postMobileTelemetry, type MobileTelemetryPayload } from "./api/client";

interface UseTelemetryLoopOptions {
  token: string | null;
  intervalSeconds: number;
  buildPayload: () => MobileTelemetryPayload;
  sender?: typeof postMobileTelemetry;
}

export function useTelemetryLoop({
  token,
  intervalSeconds,
  buildPayload,
  sender = postMobileTelemetry,
}: UseTelemetryLoopOptions): void {
  const buildRef = useRef(buildPayload);
  buildRef.current = buildPayload;

  useEffect(() => {
    if (!token) {
      return;
    }

    let timer: number | null = null;
    const intervalMs = Math.max(1000, intervalSeconds * 1000);

    const sendNow = () => {
      if (document.visibilityState === "hidden") {
        return;
      }
      if (typeof navigator !== "undefined" && navigator.onLine === false) {
        return;
      }
      void sender(token, buildRef.current()).catch(() => {});
    };

    const startTimer = () => {
      if (timer !== null) {
        window.clearInterval(timer);
      }
      timer = window.setInterval(sendNow, intervalMs);
    };

    const stopTimer = () => {
      if (timer !== null) {
        window.clearInterval(timer);
        timer = null;
      }
    };

    const handleVisibility = () => {
      if (document.visibilityState === "visible") {
        sendNow();
        startTimer();
      } else {
        stopTimer();
      }
    };

    if (document.visibilityState !== "hidden") {
      sendNow();
      startTimer();
    }

    document.addEventListener("visibilitychange", handleVisibility);
    return () => {
      stopTimer();
      document.removeEventListener("visibilitychange", handleVisibility);
    };
  }, [intervalSeconds, sender, token]);
}
