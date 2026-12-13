import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { VideoJob } from "../api/types";
import { VIDEO_JOB_POLL_INTERVAL_MS, useVideoJob } from "./useVideoJob";

describe("useVideoJob", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("polls through queued, running, and done states", async () => {
    const states: VideoJob[] = [
      {
        job_id: "j1",
        state: "queued",
        progress: { processed_frames: 0, total_frames: 4 },
        error: null,
        result: null,
      },
      {
        job_id: "j1",
        state: "running",
        progress: { processed_frames: 2, total_frames: 4 },
        error: null,
        result: null,
      },
      {
        job_id: "j1",
        state: "done",
        progress: { processed_frames: 4, total_frames: 4 },
        error: null,
        result: null,
      },
    ];
    let idx = 0;
    const api = {
      start: vi.fn().mockResolvedValue({ job_id: "j1" }),
      get: vi.fn().mockImplementation(async () => states[Math.min(idx++, states.length - 1)]),
      cancel: vi.fn().mockResolvedValue({ ok: true, job_id: "j1" }),
    };

    const { result } = renderHook(() => useVideoJob(api));
    const file = new File(["x"], "clip.mp4", { type: "video/mp4" });

    await act(async () => {
      await result.current.start(file, [], 0.35, 2.0, false);
    });
    expect(result.current.job?.state).toBe("queued");

    await act(async () => {
      await vi.advanceTimersByTimeAsync(VIDEO_JOB_POLL_INTERVAL_MS);
    });
    expect(result.current.job?.state).toBe("running");

    await act(async () => {
      await vi.advanceTimersByTimeAsync(VIDEO_JOB_POLL_INTERVAL_MS);
    });
    expect(result.current.job?.state).toBe("done");
    expect(result.current.isRunning).toBe(false);
  });

  it("handles failed, cancel, and unmount cleanup", async () => {
    const api = {
      start: vi.fn().mockResolvedValue({ job_id: "j2" }),
      get: vi.fn().mockResolvedValue({
        job_id: "j2",
        state: "failed",
        progress: { processed_frames: 0, total_frames: 2 },
        error: "decode error",
        result: null,
      }),
      cancel: vi.fn().mockResolvedValue({ ok: true, job_id: "j2" }),
    };

    const { result, unmount } = renderHook(() => useVideoJob(api));
    const file = new File(["x"], "clip.mp4", { type: "video/mp4" });

    await act(async () => {
      await result.current.start(file, [], 0.35, 2.0, false);
    });
    expect(result.current.job?.state).toBe("failed");
    expect(result.current.error).toBe("decode error");

    await act(async () => {
      await result.current.cancel();
    });
    expect(api.cancel).toHaveBeenCalledWith("j2");
    unmount();
  });
});
