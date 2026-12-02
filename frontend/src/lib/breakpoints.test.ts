import { renderHook, act } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import { useBreakpoint } from "./breakpoints";

describe("useBreakpoint", () => {
  const originalMatchMedia = window.matchMedia;

  afterEach(() => {
    window.matchMedia = originalMatchMedia;
  });

  it("returns matching breakpoint band and updates on media query change", () => {
    let width = 1400;
    const listeners = new Set<() => void>();

    window.matchMedia = (query: string) =>
      ({
        get matches() {
          if (query.includes("1280")) return width >= 1280;
          if (query.includes("1024")) return width >= 1024;
          if (query.includes("640")) return width >= 640;
          return false;
        },
        media: query,
        onchange: null,
        addEventListener: (_ev: string, cb: () => void) => {
          listeners.add(cb);
        },
        removeEventListener: (_ev: string, cb: () => void) => {
          listeners.delete(cb);
        },
        addListener: () => {},
        removeListener: () => {},
        dispatchEvent: () => true,
      }) as unknown as MediaQueryList;

    const { result } = renderHook(() => useBreakpoint());
    expect(result.current).toBe("desktop");

    act(() => {
      width = 1100;
      listeners.forEach((cb) => cb());
    });
    expect(result.current).toBe("laptop");

    act(() => {
      width = 768;
      listeners.forEach((cb) => cb());
    });
    expect(result.current).toBe("tablet");

    act(() => {
      width = 390;
      listeners.forEach((cb) => cb());
    });
    expect(result.current).toBe("mobile");
  });
});
