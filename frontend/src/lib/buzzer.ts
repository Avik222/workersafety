import type { RiskLevel } from "../api/types";

const MUTE_STORAGE_KEY = "wsrms_buzzer_muted";

export interface BuzzerDeps {
  createAudioContext?: () => AudioContext | null;
  vibrate?: (pattern: number | number[]) => void;
  storage?: Pick<Storage, "getItem" | "setItem"> | null;
}

function defaultCreateAudioContext(): AudioContext | null {
  if (typeof window === "undefined") return null;
  const Ctor =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctor) return null;
  try {
    return new Ctor();
  } catch {
    return null;
  }
}

export function loadMutedState(storage?: Pick<Storage, "getItem"> | null): boolean {
  try {
    const target = storage ?? (typeof window !== "undefined" ? window.localStorage : null);
    if (!target) return false;
    return target.getItem(MUTE_STORAGE_KEY) === "true";
  } catch {
    return false;
  }
}

export function saveMutedState(
  muted: boolean,
  storage?: Pick<Storage, "setItem"> | null
): void {
  try {
    const target = storage ?? (typeof window !== "undefined" ? window.localStorage : null);
    if (!target) return;
    target.setItem(MUTE_STORAGE_KEY, muted ? "true" : "false");
  } catch {
    return;
  }
}

export interface BuzzerController {
  arm: () => void;
  isArmed: () => boolean;
  isMuted: () => boolean;
  setMuted: (muted: boolean) => void;
  playAlert: (severity: RiskLevel, logLevels: RiskLevel[]) => boolean;
}

export function createBuzzer(deps: BuzzerDeps = {}): BuzzerController {
  let armed = false;
  let muted = loadMutedState(deps.storage);
  let ctx: AudioContext | null = null;

  const getContext = (): AudioContext | null => {
    if (ctx) return ctx;
    const factory = deps.createAudioContext ?? defaultCreateAudioContext;
    ctx = factory();
    return ctx;
  };

  const triggerTone = (freqHz: number, startOffsetSec: number, durationSec: number) => {
    const audioCtx = getContext();
    if (!audioCtx) return;
    if (audioCtx.state === "suspended" && typeof audioCtx.resume === "function") {
      void audioCtx.resume();
    }
    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    osc.type = "square";
    osc.frequency.setValueAtTime(freqHz, audioCtx.currentTime + startOffsetSec);
    gain.gain.setValueAtTime(0.08, audioCtx.currentTime + startOffsetSec);
    gain.gain.exponentialRampToValueAtTime(
      0.001,
      audioCtx.currentTime + startOffsetSec + durationSec
    );
    osc.connect(gain);
    gain.connect(audioCtx.destination);
    osc.start(audioCtx.currentTime + startOffsetSec);
    osc.stop(audioCtx.currentTime + startOffsetSec + durationSec);
  };

  const triggerVibrate = (pattern: number[]) => {
    try {
      const vib =
        deps.vibrate ??
        (typeof navigator !== "undefined" && typeof navigator.vibrate === "function"
          ? (p: number | number[]) => navigator.vibrate(p)
          : null);
      if (vib) vib(pattern);
    } catch {
      return;
    }
  };

  return {
    arm: () => {
      armed = true;
      const audioCtx = getContext();
      if (audioCtx && audioCtx.state === "suspended" && typeof audioCtx.resume === "function") {
        void audioCtx.resume();
      }
    },
    isArmed: () => armed,
    isMuted: () => muted,
    setMuted: (nextMuted: boolean) => {
      muted = nextMuted;
      saveMutedState(nextMuted, deps.storage);
    },
    playAlert: (severity: RiskLevel, logLevels: RiskLevel[]) => {
      if (!armed || muted || !logLevels.includes(severity)) {
        return false;
      }
      if (severity === "CRITICAL") {
        triggerTone(880, 0, 0.12);
        triggerTone(660, 0.15, 0.12);
        triggerTone(880, 0.3, 0.16);
        triggerVibrate([140, 80, 140, 80, 220]);
      } else {
        triggerTone(587, 0, 0.14);
        triggerVibrate([150]);
      }
      return true;
    },
  };
}
