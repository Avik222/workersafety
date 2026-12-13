export type FallFlowPhase = "idle" | "countdown" | "notified" | "acknowledged";

export interface FallFlowState {
  phase: FallFlowPhase;
  secondsLeft: number;
  confirmedBy: "worker" | "timeout" | null;
  acknowledgedAt: string | null;
}

export type FallFlowAction =
  | { type: "suspected"; countdownS: number }
  | { type: "tick" }
  | { type: "confirm_worker" }
  | { type: "cancel" }
  | { type: "help_acknowledged"; ts: string }
  | { type: "dismiss" };

export function createInitialFallFlowState(): FallFlowState {
  return {
    phase: "idle",
    secondsLeft: 0,
    confirmedBy: null,
    acknowledgedAt: null,
  };
}

export function fallFlowReducer(
  state: FallFlowState,
  action: FallFlowAction
): FallFlowState {
  if (action.type === "suspected") {
    if (state.phase !== "idle") {
      return state;
    }
    return {
      phase: "countdown",
      secondsLeft: Math.max(1, action.countdownS),
      confirmedBy: null,
      acknowledgedAt: null,
    };
  }

  if (action.type === "tick") {
    if (state.phase !== "countdown") {
      return state;
    }
    const next = state.secondsLeft - 1;
    if (next <= 0) {
      return {
        phase: "notified",
        secondsLeft: 0,
        confirmedBy: "timeout",
        acknowledgedAt: null,
      };
    }
    return { ...state, secondsLeft: next };
  }

  if (action.type === "confirm_worker") {
    if (state.phase !== "countdown") {
      return state;
    }
    return {
      phase: "notified",
      secondsLeft: 0,
      confirmedBy: "worker",
      acknowledgedAt: null,
    };
  }

  if (action.type === "cancel" || action.type === "dismiss") {
    return createInitialFallFlowState();
  }

  if (action.type === "help_acknowledged") {
    if (state.phase !== "notified") {
      return state;
    }
    return {
      ...state,
      phase: "acknowledged",
      acknowledgedAt: action.ts,
    };
  }

  return state;
}
