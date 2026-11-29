import { describe, expect, it } from "vitest";

import { createZoneDrawingState, zoneDrawingReducer } from "./zoneReducer";

describe("zoneDrawingReducer", () => {
  it("adds vertices, undoes, closes, cancels, and enforces limits", () => {
    let state = createZoneDrawingState(1, 3);

    state = zoneDrawingReducer(state, { type: "add_vertex", point: [0.1, 0.1] });
    state = zoneDrawingReducer(state, { type: "add_vertex", point: [0.5, 0.1] });
    state = zoneDrawingReducer(state, { type: "undo_vertex" });
    expect(state.draftPoints).toHaveLength(1);

    state = zoneDrawingReducer(state, { type: "add_vertex", point: [0.5, 0.1] });
    state = zoneDrawingReducer(state, { type: "add_vertex", point: [0.3, 0.5] });
    state = zoneDrawingReducer(state, { type: "add_vertex", point: [0.2, 0.4] });
    expect(state.draftPoints).toHaveLength(3);
    expect(state.notice).toContain("Maximum of 3 points");

    state = zoneDrawingReducer(state, { type: "close_zone", name: "Pit" });
    expect(state.zones).toHaveLength(1);
    expect(state.zones[0].name).toBe("Pit");
    expect(state.draftPoints).toHaveLength(0);

    state = zoneDrawingReducer(state, { type: "add_vertex", point: [0.2, 0.2] });
    expect(state.draftPoints).toHaveLength(0);
    expect(state.notice).toContain("Maximum of 1 zones");

    state = zoneDrawingReducer(state, { type: "delete_zone", id: state.zones[0].id });
    expect(state.zones).toHaveLength(0);

    state = zoneDrawingReducer(state, { type: "add_vertex", point: [0.2, 0.2] });
    state = zoneDrawingReducer(state, { type: "cancel_draft" });
    expect(state.draftPoints).toHaveLength(0);
  });
});
