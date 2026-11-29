import { renderHook, act } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { useDebouncedCallback } from "./debounce";

describe("useDebouncedCallback", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("coalesces rapid calls and invokes only the latest after delay", () => {
    const spy = vi.fn();
    const { result } = renderHook(() => useDebouncedCallback(spy, 150));

    act(() => {
      result.current.schedule(10);
      vi.advanceTimersByTime(100);
      result.current.schedule(25);
      vi.advanceTimersByTime(100);
    });

    expect(spy).not.toHaveBeenCalled();

    act(() => {
      vi.advanceTimersByTime(50);
    });

    expect(spy).toHaveBeenCalledTimes(1);
    expect(spy).toHaveBeenCalledWith(25);
  });

  it("cancels pending invocation when cancel is called", () => {
    const spy = vi.fn();
    const { result } = renderHook(() => useDebouncedCallback(spy, 150));

    act(() => {
      result.current.schedule(42);
      result.current.cancel();
      vi.advanceTimersByTime(300);
    });

    expect(spy).not.toHaveBeenCalled();
  });
});
