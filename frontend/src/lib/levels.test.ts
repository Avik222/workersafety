import { describe, expect, it } from "vitest";

import { LEVEL_STYLES, formatBadge } from "./levels";

describe("levels and badge formatter", () => {
  it("defines styles for all four risk levels", () => {
    expect(LEVEL_STYLES.LOW.label).toBe("LOW");
    expect(LEVEL_STYLES.MODERATE.label).toBe("MODERATE");
    expect(LEVEL_STYLES.HIGH.label).toBe("HIGH");
    expect(LEVEL_STYLES.CRITICAL.label).toBe("CRITICAL");
  });

  it("formats worker badge text exactly", () => {
    expect(
      formatBadge({
        name: "Worker #042",
        risk: { score: 24, level: "LOW" },
      })
    ).toBe("Worker #042 | Score: 24 (LOW)");
  });
});
