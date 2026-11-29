import type { DrawnZone } from "../api/types";
import { validatePolygon } from "./geometry";

export interface ZoneDrawingState {
  zones: DrawnZone[];
  draftPoints: Array<[number, number]>;
  maxZones: number;
  maxPointsPerZone: number;
  notice: string | null;
}

export type ZoneDrawingAction =
  | { type: "add_vertex"; point: [number, number] }
  | { type: "undo_vertex" }
  | { type: "close_zone"; name?: string }
  | { type: "cancel_draft" }
  | { type: "delete_zone"; id: string }
  | { type: "rename_zone"; id: string; name: string }
  | { type: "clear_all" }
  | { type: "set_limits"; maxZones: number; maxPointsPerZone: number };

export function createZoneDrawingState(
  maxZones: number,
  maxPointsPerZone: number
): ZoneDrawingState {
  return {
    zones: [],
    draftPoints: [],
    maxZones,
    maxPointsPerZone,
    notice: null,
  };
}

export function zoneDrawingReducer(
  state: ZoneDrawingState,
  action: ZoneDrawingAction
): ZoneDrawingState {
  switch (action.type) {
    case "add_vertex": {
      if (state.draftPoints.length === 0 && state.zones.length >= state.maxZones) {
        return {
          ...state,
          notice: `Maximum of ${state.maxZones} zones reached.`,
        };
      }
      if (state.draftPoints.length >= state.maxPointsPerZone) {
        return {
          ...state,
          notice: `Maximum of ${state.maxPointsPerZone} points per zone reached.`,
        };
      }
      const last = state.draftPoints[state.draftPoints.length - 1];
      if (
        last &&
        Math.hypot(last[0] - action.point[0], last[1] - action.point[1]) < 1e-4
      ) {
        return state;
      }
      return {
        ...state,
        draftPoints: [...state.draftPoints, action.point],
        notice: null,
      };
    }
    case "undo_vertex":
      if (state.draftPoints.length === 0) return state;
      return {
        ...state,
        draftPoints: state.draftPoints.slice(0, -1),
        notice: null,
      };
    case "close_zone": {
      const check = validatePolygon(state.draftPoints);
      if (!check.valid) {
        return {
          ...state,
          notice: check.reason,
        };
      }
      if (state.zones.length >= state.maxZones) {
        return {
          ...state,
          draftPoints: [],
          notice: `Maximum of ${state.maxZones} zones reached.`,
        };
      }
      const nextIndex = state.zones.length + 1;
      const newZone: DrawnZone = {
        id: `z${Date.now()}_${nextIndex}`,
        name: action.name?.trim() || `Danger zone ${nextIndex}`,
        points: state.draftPoints,
      };
      return {
        ...state,
        zones: [...state.zones, newZone],
        draftPoints: [],
        notice: null,
      };
    }
    case "cancel_draft":
      return { ...state, draftPoints: [], notice: null };
    case "delete_zone":
      return {
        ...state,
        zones: state.zones.filter((z) => z.id !== action.id),
        notice: null,
      };
    case "rename_zone":
      return {
        ...state,
        zones: state.zones.map((z) =>
          z.id === action.id ? { ...z, name: action.name } : z
        ),
      };
    case "clear_all":
      return { ...state, zones: [], draftPoints: [], notice: null };
    case "set_limits":
      return {
        ...state,
        maxZones: action.maxZones,
        maxPointsPerZone: action.maxPointsPerZone,
      };
  }
}
