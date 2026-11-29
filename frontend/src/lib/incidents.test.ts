import { describe, expect, it } from "vitest";

import type { Incident } from "../api/types";
import {
  mergeIncidentList,
  selectAlertBannerIncident,
  shouldTriggerAlert,
} from "./incidents";

function makeIncident(overrides: Partial<Incident> = {}): Incident {
  return {
    id: 1,
    ts: "2026-11-29T10:00:00Z",
    type: "risk_level",
    severity: "HIGH",
    source: "twin",
    worker_id: "042",
    zone_id: "zone_pit",
    score: 65,
    message: "Test incident",
    details: {},
    acknowledged: false,
    alert_latency_ms: 8.2,
    ...overrides,
  };
}

describe("incident merge and alert selection", () => {
  it("merges incidents by id and replaces updates in place", () => {
    const first = makeIncident({ id: 1, acknowledged: false });
    const second = makeIncident({ id: 2, severity: "CRITICAL" });

    let list = mergeIncidentList([], first);
    list = mergeIncidentList(list, second);
    expect(list.map((i) => i.id)).toEqual([2, 1]);

    const acked = makeIncident({ id: 1, acknowledged: true });
    list = mergeIncidentList(list, acked);
    expect(list).toHaveLength(2);
    expect(list.find((i) => i.id === 1)?.acknowledged).toBe(true);
  });

  it("respects log_levels and dismissed ids for alert banner selection", () => {
    const low = makeIncident({ id: 1, severity: "LOW" });
    const high = makeIncident({ id: 2, severity: "HIGH" });
    const crit = makeIncident({ id: 3, severity: "CRITICAL" });

    expect(shouldTriggerAlert(low, ["HIGH", "CRITICAL"])).toBe(false);
    expect(shouldTriggerAlert(high, ["HIGH", "CRITICAL"])).toBe(true);

    const active = selectAlertBannerIncident(
      [crit, high, low],
      ["HIGH", "CRITICAL"],
      new Set([3])
    );
    expect(active?.id).toBe(2);
  });
});
