import { useCallback, useEffect, useRef, useState } from "react";

import { cancelVideoJob, getVideoJob, startVideoJob } from "../api/client";
import type { DrawnZone, VideoJob, VideoJobState } from "../api/types";

export const VIDEO_JOB_POLL_INTERVAL_MS = 500;

const TERMINAL_STATES = new Set<VideoJobState>(["done", "failed", "cancelled"]);

export interface VideoJobApi {
  start: typeof startVideoJob;
  get: typeof getVideoJob;
  cancel: typeof cancelVideoJob;
}

const DEFAULT_API: VideoJobApi = {
  start: startVideoJob,
  get: getVideoJob,
  cancel: cancelVideoJob,
};

export function useVideoJob(api: VideoJobApi = DEFAULT_API) {
  const [job, setJob] = useState<VideoJob | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [elapsedMs, setElapsedMs] = useState(0);
  const timerRef = useRef<number | null>(null);
  const startedAtRef = useRef<number | null>(null);
  const unmountedRef = useRef(false);

  const stopPolling = useCallback(() => {
    if (timerRef.current !== null) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
  }, []);

  useEffect(() => {
    unmountedRef.current = false;
    return () => {
      unmountedRef.current = true;
      stopPolling();
    };
  }, [stopPolling]);

  const pollOnce = useCallback(
    async (jobId: string) => {
      try {
        const next = await api.get(jobId);
        if (unmountedRef.current) {
          return;
        }
        setJob(next);
        if (startedAtRef.current !== null) {
          setElapsedMs(Date.now() - startedAtRef.current);
        }
        if (TERMINAL_STATES.has(next.state)) {
          stopPolling();
          if (next.state === "failed" && next.error) {
            setError(next.error);
          }
        }
      } catch (err) {
        if (unmountedRef.current) {
          return;
        }
        stopPolling();
        setError(err instanceof Error ? err.message : "Failed to poll video job");
      }
    },
    [api, stopPolling]
  );

  const start = useCallback(
    async (
      file: File,
      zones: DrawnZone[],
      conf: number,
      sampleFps: number,
      logIncidents: boolean
    ) => {
      stopPolling();
      setError(null);
      setElapsedMs(0);
      startedAtRef.current = Date.now();
      const accepted = await api.start(file, zones, conf, sampleFps, logIncidents);
      if (unmountedRef.current) {
        return null;
      }
      setJob({
        job_id: accepted.job_id,
        state: "queued",
        progress: { processed_frames: 0, total_frames: 0 },
        error: null,
        result: null,
      });
      timerRef.current = window.setInterval(() => {
        void pollOnce(accepted.job_id);
      }, VIDEO_JOB_POLL_INTERVAL_MS);
      void pollOnce(accepted.job_id);
      return accepted.job_id;
    },
    [api, pollOnce, stopPolling]
  );

  const cancel = useCallback(async () => {
    if (!job) {
      return;
    }
    stopPolling();
    try {
      await api.cancel(job.job_id);
    } catch {
    }
    if (!unmountedRef.current) {
      setJob((prev) => (prev ? { ...prev, state: "cancelled", result: null } : null));
    }
  }, [api, job, stopPolling]);

  const reset = useCallback(() => {
    stopPolling();
    setJob(null);
    setError(null);
    setElapsedMs(0);
    startedAtRef.current = null;
  }, [stopPolling]);

  const isRunning = job !== null && !TERMINAL_STATES.has(job.state);

  return {
    job,
    error,
    elapsedMs,
    isRunning,
    start,
    cancel,
    reset,
  };
}
