export type SosFlowPhase =
  | "idle"
  | "holding"
  | "sent_cancellable"
  | "waiting"
  | "acknowledged";

export interface SosFlowState {
  phase: SosFlowPhase;
  cancelSecondsLeft: number;
  acknowledgedAt: string | null;
}

export type SosFlowAction =
  | { type: "hold_start" }
  | { type: "hold_cancel" }
  | { type: "hold_complete"; cancelWindowS: number }
  | { type: "cancel_tick" }
  | { type: "cancel_sos" }
  | { type: "help_acknowledged"; ts: string }
  | { type: "dismiss" };

export function createInitialSosFlowState(): SosFlowState {
  return {
    phase: "idle",
    cancelSecondsLeft: 0,
    acknowledgedAt: null,
  };
}

export function sosFlowReducer(
  state: SosFlowState,
  action: SosFlowAction
): SosFlowState {
  if (action.type === "hold_start") {
    if (state.phase !== "idle") {
      return state;
    }
    return { ...state, phase: "holding" };
  }

  if (action.type === "hold_cancel") {
    if (state.phase !== "holding") {
      return state;
    }
    return createInitialSosFlowState();
  }

  if (action.type === "hold_complete") {
    const win = Math.max(0, action.cancelWindowS);
    return {
      phase: win > 0 ? "sent_cancellable" : "waiting",
      cancelSecondsLeft: win,
      acknowledgedAt: null,
    };
  }

  if (action.type === "cancel_tick") {
    if (state.phase !== "sent_cancellable") {
      return state;
    }
    const next = state.cancelSecondsLeft - 1;
    if (next <= 0) {
      return {
        phase: "waiting",
        cancelSecondsLeft: 0,
        acknowledgedAt: null,
      };
    }
    return { ...state, cancelSecondsLeft: next };
  }

  if (action.type === "cancel_sos" || action.type === "dismiss") {
    return createInitialSosFlowState();
  }

  if (action.type === "help_acknowledged") {
    if (state.phase !== "sent_cancellable" && state.phase !== "waiting") {
      return state;
    }
    return {
      phase: "acknowledged",
      cancelSecondsLeft: 0,
      acknowledgedAt: action.ts,
    };
  }

  return state;
}
