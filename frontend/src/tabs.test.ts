import { describe, expect, it } from "vitest";

import { parseTabFromHash, tabToHash } from "./tabs";

describe("tab hash parsing", () => {
  it("parses known hashes and defaults unknown hashes to twin", () => {
    expect(parseTabFromHash("#twin")).toBe("twin");
    expect(parseTabFromHash("#scanner")).toBe("scanner");
    expect(parseTabFromHash("#analytics")).toBe("analytics");
    expect(parseTabFromHash("#/Scanner")).toBe("scanner");
    expect(parseTabFromHash("#unknown")).toBe("twin");
    expect(parseTabFromHash("")).toBe("twin");
    expect(tabToHash("analytics")).toBe("#analytics");
  });
});
