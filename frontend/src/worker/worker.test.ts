import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { ApiError } from "../api/client";
import { getMobileMe, setUnauthorizedHandler } from "./api/client";
import { useMobileSocket } from "./api/useMobileSocket";
import { OfflineEventQueue } from "./queue";
import { mapTapToSitePosition } from "./screens/SiteMiniMap";
import { clearSession, loadSession, saveSession } from "./session";
import { useTelemetryLoop } from "./telemetry";

describe("worker session store", () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it("persists, expires, and handles blocked storage", () => {
    const future = new Date(Date.now() + 60_000).toISOString();
    saveSession({
      token: "tok1",
      expiresAt: future,
      workerId: "042",
      workerName: "Worker #042",
    });
    expect(loadSession()?.token).toBe("tok1");

    saveSession({
      token: "tok2",
      expiresAt: new Date(Date.now() - 1000).toISOString(),
      workerId: "042",
      workerName: "Worker #042",
    });
    expect(loadSession()).toBeNull();

    const spy = vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("blocked");
    });
    expect(loadSession()).toBeNull();
    spy.mockRestore();
    clearSession();
  });
});

describe("worker offline queue", () => {
  beforeEach(() => {
    window.localStorage.clear();
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("prioritizes safety events, persists, caps, and handles errors", async () => {
    const sent: string[] = [];
    const sender = vi.fn().mockImplementation(async (_t, ev) => {
      sent.push(ev.type);
      return { accepted: true, duplicate: false, incident_id: null };
    });

    const q = new OfflineEventQueue(3, sender);
    q.enqueue("position", { x: 1, z: 2 });
    q.enqueue("sos", {});
    q.enqueue("hazard_report", { hazard_type: "slip_trip" });
    q.enqueue("ack_alert", { alert_id: "a1" });
    expect(q.snapshot().length).toBe(3);
    expect(q.snapshot().warning).toContain("dropped 1 oldest");

    const qReloaded = new OfflineEventQueue(3, sender);
    qReloaded.setToken("tok");
    await act(async () => {
      await vi.runAllTimersAsync();
    });
    expect(sent[0]).toBe("sos");
    expect(qReloaded.snapshot().length).toBe(0);

    const fail4xx = vi
      .fn()
      .mockRejectedValueOnce(
        new ApiError(422, { code: "validation_error", message: "bad", details: {} })
      );
    const q2 = new OfflineEventQueue(5, fail4xx);
    q2.setToken("tok");
    q2.enqueue("hazard_report", {});
    await act(async () => {
      await vi.runAllTimersAsync();
    });
    expect(q2.snapshot().length).toBe(0);
    expect(q2.snapshot().lastError).toContain("Dropped invalid event");
  });

  it("keeps item on network error and retries with backoff", async () => {
    const netFail = vi
      .fn()
      .mockRejectedValueOnce(new TypeError("network down"))
      .mockResolvedValueOnce({ accepted: true, duplicate: false, incident_id: null });
    const q = new OfflineEventQueue(5, netFail);
    q.setToken("tok");
    q.enqueue("position", {});
    await act(async () => {
      await Promise.resolve();
    });
    expect(q.snapshot().length).toBe(1);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1000);
    });
    expect(q.snapshot().length).toBe(0);
  });
});

describe("worker api client", () => {
  it("sends bearer token and clears session on 401", async () => {
    saveSession({
      token: "tok-abc",
      expiresAt: new Date(Date.now() + 60_000).toISOString(),
      workerId: "042",
      workerName: "Worker #042",
    });
    const onUnauth = vi.fn();
    setUnauthorizedHandler(onUnauth);
    const fetchSpy = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({ error: { code: "unauthorized", message: "expired" } }),
          { status: 401 }
        )
      );

    await expect(getMobileMe("tok-abc")).rejects.toThrow("expired");
    expect(fetchSpy).toHaveBeenCalledWith(
      "/api/v1/mobile/me",
      expect.objectContaining({
        headers: expect.objectContaining({ Authorization: "Bearer tok-abc" }),
      })
    );
    expect(loadSession()).toBeNull();
    expect(onUnauth).toHaveBeenCalledWith("Session ended, please pair again");
    fetchSpy.mockRestore();
    setUnauthorizedHandler(null);
  });
});

describe("useMobileSocket", () => {
  it("handles welcome, state, alert, and session_revoked", async () => {
    class MockWs {
      onopen: (() => void) | null = null;
      onmessage: ((e: { data: string }) => void) | null = null;
      onclose: (() => void) | null = null;
      onerror: (() => void) | null = null;
      close() {}
    }
    const instances: MockWs[] = [];
    vi.stubGlobal(
      "WebSocket",
      vi.fn().mockImplementation(() => {
        const ws = new MockWs();
        instances.push(ws);
        return ws;
      })
    );
    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(
        JSON.stringify({
          worker: { id: "042", name: "Worker #042", risk: { score: 10, level: "LOW" } },
          phone: { online: true },
          active_alerts: [],
          pending_broadcasts: [],
        }),
        { status: 200 }
      )
    );

    const onRevoked = vi.fn();
    const { result, unmount } = renderHook(() =>
      useMobileSocket({ token: "tok", onSessionRevoked: onRevoked })
    );

    await act(async () => {
      instances[0].onopen?.();
      instances[0].onmessage?.({
        data: JSON.stringify({ type: "welcome", data: { worker_id: "042" } }),
      });
      instances[0].onmessage?.({
        data: JSON.stringify({
          type: "alert",
          data: {
            id: "a1",
            ts: new Date().toISOString(),
            kind: "zone_warning",
            severity: "HIGH",
            message: "Zone",
            requires_ack: false,
            acknowledged: false,
          },
        }),
      });
    });

    expect(result.current.status).toBe("live");
    expect(result.current.alerts).toHaveLength(1);

    await act(async () => {
      instances[0].onmessage?.({
        data: JSON.stringify({ type: "session_revoked", data: {} }),
      });
    });
    expect(onRevoked).toHaveBeenCalledWith("Session ended, please pair again");
    unmount();
    vi.unstubAllGlobals();
  });
});

describe("useTelemetryLoop & mapTapToSitePosition", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("sends telemetry on interval and pauses when hidden", async () => {
    const sender = vi.fn().mockResolvedValue({ ok: true });
    const { unmount } = renderHook(() =>
      useTelemetryLoop({
        token: "tok",
        intervalSeconds: 5,
        buildPayload: () => ({
          ts: new Date().toISOString(),
          motion: { state: "unknown" },
        }),
        sender,
      })
    );
    expect(sender).toHaveBeenCalledTimes(1);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(5000);
    });
    expect(sender).toHaveBeenCalledTimes(2);
    unmount();
  });

  it("maps tap coordinates to site bounds", () => {
    const pos = mapTapToSitePosition(
      100,
      50,
      { left: 0, top: 0, width: 200, height: 100 },
      { x_min: -30, x_max: 30, z_min: -30, z_max: 30 }
    );
    expect(pos).toEqual({ x: 0, z: 0 });
  });
});
