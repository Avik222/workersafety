import type { RiskLevel } from "../api/types";

let audioCtx: AudioContext | null = null;
let audioUnlocked = false;

export function unlockWorkerAudio(): boolean {
  if (typeof window === "undefined") {
    return false;
  }
  const Ctx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext })
      .webkitAudioContext;
  if (!Ctx) {
    return false;
  }
  if (!audioCtx) {
    audioCtx = new Ctx();
  }
  if (audioCtx.state === "suspended") {
    void audioCtx.resume().catch(() => {});
  }
  audioUnlocked = true;
  return true;
}

export function isWorkerAudioUnlocked(): boolean {
  return audioUnlocked;
}

export function playWorkerAlertTone(severity: RiskLevel, muted = false): void {
  if (muted || !audioUnlocked || !audioCtx) {
    return;
  }
  try {
    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    osc.type = severity === "CRITICAL" ? "sawtooth" : "triangle";
    osc.frequency.value = severity === "CRITICAL" ? 880 : severity === "HIGH" ? 660 : 520;
    gain.gain.value = severity === "CRITICAL" ? 0.18 : 0.12;
    osc.connect(gain);
    gain.connect(audioCtx.destination);
    const now = audioCtx.currentTime;
    osc.start(now);
    osc.stop(now + (severity === "CRITICAL" ? 0.35 : 0.2));
  } catch {
  }
}

export function vibrateWorker(pattern: number | number[]): boolean {
  if (
    typeof navigator !== "undefined" &&
    typeof navigator.vibrate === "function"
  ) {
    try {
      return navigator.vibrate(pattern);
    } catch {
      return false;
    }
  }
  return false;
}
