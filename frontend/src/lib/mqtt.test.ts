import { describe, expect, it } from "vitest";

import type { MqttMessage } from "../api/types";
import {
  classifyTopic,
  createMqttBufferState,
  filterMqttEntries,
  mqttBufferReducer,
} from "./mqtt";

function makeMsg(topic: string, ts = "2026-11-29T10:00:00Z"): MqttMessage {
  return { topic, qos: 0, ts, payload: { ok: true } };
}

describe("mqtt buffer reducer and filters", () => {
  it("classifies topics accurately", () => {
    expect(classifyTopic("site/site01/worker/042/telemetry")).toBe("telemetry");
    expect(classifyTopic("site/site01/worker/042/risk")).toBe("risk");
    expect(classifyTopic("site/site01/zone/zone_pit/telemetry")).toBe("zone");
    expect(classifyTopic("site/site01/alerts")).toBe("alerts");
  });

  it("caps entries at configured size and respects pause/clear", () => {
    let state = createMqttBufferState(3);
    state = mqttBufferReducer(state, {
      type: "append",
      message: makeMsg("site/site01/worker/042/telemetry"),
      receivedAtMs: 1000,
    });
    state = mqttBufferReducer(state, {
      type: "append",
      message: makeMsg("site/site01/worker/042/risk"),
      receivedAtMs: 1100,
    });
    state = mqttBufferReducer(state, {
      type: "append",
      message: makeMsg("site/site01/zone/zone_pit/telemetry"),
      receivedAtMs: 1200,
    });
    state = mqttBufferReducer(state, {
      type: "append",
      message: makeMsg("site/site01/alerts"),
      receivedAtMs: 1300,
    });

    expect(state.entries).toHaveLength(3);
    expect(state.entries[0].category).toBe("risk");
    expect(state.entries[2].category).toBe("alerts");

    state = mqttBufferReducer(state, { type: "set_paused", paused: true });
    state = mqttBufferReducer(state, {
      type: "append",
      message: makeMsg("site/site01/worker/018/telemetry"),
      receivedAtMs: 1400,
    });
    expect(state.entries).toHaveLength(3);

    expect(filterMqttEntries(state.entries, "alerts")).toHaveLength(1);
    expect(filterMqttEntries(state.entries, "all")).toHaveLength(3);

    state = mqttBufferReducer(state, { type: "clear" });
    expect(state.entries).toHaveLength(0);
  });
});
