export type SoundCategory =
  | "notification"
  | "warning"
  | "danger"
  | "sos"
  | "broadcast"
  | "paired"
  | "acknowledged";

export interface SoundOption {
  id: string;
  label: string;
  file: string;
}

export const SOUND_CATEGORIES: Array<{ id: SoundCategory; label: string; critical?: boolean }> = [
  { id: "notification", label: "Notification" },
  { id: "warning", label: "Warning" },
  { id: "danger", label: "Danger" },
  { id: "sos", label: "SOS / Fall Alarm", critical: true },
  { id: "broadcast", label: "Broadcast" },
  { id: "paired", label: "Phone Paired" },
  { id: "acknowledged", label: "Acknowledged" },
];

export const SOUND_OPTIONS: Record<SoundCategory, SoundOption[]> = {
  notification: [
    { id: "click1", label: "Soft Click 1", file: "/sounds/click1.wav" },
    { id: "rollover1", label: "Gentle Chime 1", file: "/sounds/rollover1.wav" },
    { id: "rollover2", label: "Gentle Chime 2", file: "/sounds/rollover2.wav" },
  ],
  warning: [
    { id: "switch10", label: "Alert Tone 1", file: "/sounds/switch10.wav" },
    { id: "switch11", label: "Alert Tone 2", file: "/sounds/switch11.wav" },
    { id: "rollover3", label: "Alert Tone 3", file: "/sounds/rollover3.wav" },
  ],
  danger: [
    { id: "switch12", label: "Danger Pulse 1", file: "/sounds/switch12.wav" },
    { id: "switch13", label: "Danger Pulse 2", file: "/sounds/switch13.wav" },
    { id: "switch14", label: "Danger Pulse 3", file: "/sounds/switch14.wav" },
  ],
  sos: [
    { id: "switch15", label: "Critical Siren 1", file: "/sounds/switch15.wav" },
    { id: "switch16", label: "Critical Siren 2", file: "/sounds/switch16.wav" },
    { id: "click5", label: "Critical Beacon", file: "/sounds/click5.wav" },
  ],
  broadcast: [
    { id: "rollover4", label: "Broadcast Chime 1", file: "/sounds/rollover4.wav" },
    { id: "rollover5", label: "Broadcast Chime 2", file: "/sounds/rollover5.wav" },
    { id: "rollover6", label: "Broadcast Chime 3", file: "/sounds/rollover6.wav" },
  ],
  paired: [
    { id: "mouseclick1", label: "Paired Confirm 1", file: "/sounds/mouseclick1.wav" },
    { id: "mouserelease1", label: "Paired Confirm 2", file: "/sounds/mouserelease1.wav" },
    { id: "switch1", label: "Paired Confirm 3", file: "/sounds/switch1.wav" },
  ],
  acknowledged: [
    { id: "click2", label: "Ack Tone 1", file: "/sounds/click2.wav" },
    { id: "click3", label: "Ack Tone 2", file: "/sounds/click3.wav" },
    { id: "click4", label: "Ack Tone 3", file: "/sounds/click4.wav" },
  ],
};

const VOLUME_KEY = "wsrms_audio_volume";
const MUTE_KEY = "wsrms_audio_muted";
const SELECTION_KEY = "wsrms_sound_selections";

class AudioManager {
  private ctx: AudioContext | null = null;
  private buffers = new Map<string, AudioBuffer>();
  private currentSource: AudioBufferSourceNode | null = null;
  private criticalTimer: number | null = null;
  private volume = 0.8;
  private muted = false;
  private selections: Record<SoundCategory, string>;

  constructor() {
    this.volume = this.loadNumber(VOLUME_KEY, 0.8);
    this.muted = this.loadBool(MUTE_KEY, false);
    this.selections = this.loadSelections();
  }

  private loadNumber(key: string, fallback: number): number {
    try {
      const raw = window.localStorage.getItem(key);
      if (raw === null) return fallback;
      const num = Number(raw);
      return Number.isFinite(num) ? Math.min(1, Math.max(0, num)) : fallback;
    } catch {
      return fallback;
    }
  }

  private loadBool(key: string, fallback: boolean): boolean {
    try {
      const raw = window.localStorage.getItem(key);
      return raw === null ? fallback : raw === "true";
    } catch {
      return fallback;
    }
  }

  private loadSelections(): Record<SoundCategory, string> {
    const defaults: Record<SoundCategory, string> = {
      notification: SOUND_OPTIONS.notification[0].id,
      warning: SOUND_OPTIONS.warning[0].id,
      danger: SOUND_OPTIONS.danger[0].id,
      sos: SOUND_OPTIONS.sos[0].id,
      broadcast: SOUND_OPTIONS.broadcast[0].id,
      paired: SOUND_OPTIONS.paired[0].id,
      acknowledged: SOUND_OPTIONS.acknowledged[0].id,
    };
    try {
      const raw = window.localStorage.getItem(SELECTION_KEY);
      if (!raw) return defaults;
      return { ...defaults, ...(JSON.parse(raw) as Partial<Record<SoundCategory, string>>) };
    } catch {
      return defaults;
    }
  }

  private getContext(): AudioContext | null {
    if (typeof window === "undefined") return null;
    if (!this.ctx) {
      const Ctor =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (Ctor) {
        this.ctx = new Ctor();
      }
    }
    if (this.ctx && this.ctx.state === "suspended") {
      void this.ctx.resume();
    }
    return this.ctx;
  }

  unlock(): void {
    this.getContext();
  }

  async preloadAll(): Promise<void> {
    const ctx = this.getContext();
    if (!ctx) return;
    const files = Object.values(SOUND_OPTIONS).flat().map((o) => o.file);
    await Promise.all(
      files.map(async (file) => {
        if (this.buffers.has(file)) return;
        try {
          const res = await fetch(file);
          if (!res.ok) return;
          const arr = await res.arrayBuffer();
          const decoded = await ctx.decodeAudioData(arr);
          this.buffers.set(file, decoded);
        } catch {
        }
      })
    );
  }

  getVolume(): number {
    return this.volume;
  }

  setVolume(next: number): void {
    this.volume = Math.min(1, Math.max(0, next));
    try {
      window.localStorage.setItem(VOLUME_KEY, String(this.volume));
    } catch {
    }
  }

  isMuted(): boolean {
    return this.muted;
  }

  setMuted(next: boolean): void {
    this.muted = next;
    try {
      window.localStorage.setItem(MUTE_KEY, next ? "true" : "false");
    } catch {
    }
    if (next) {
      this.stopCurrent();
    }
  }

  getSelection(category: SoundCategory): string {
    return this.selections[category];
  }

  setSelection(category: SoundCategory, optionId: string): void {
    this.selections[category] = optionId;
    try {
      window.localStorage.setItem(SELECTION_KEY, JSON.stringify(this.selections));
    } catch {
    }
  }

  private stopCurrent(): void {
    if (this.currentSource) {
      try {
        this.currentSource.stop();
      } catch {
      }
      this.currentSource = null;
    }
  }

  async playFile(file: string, vibratePattern?: number[]): Promise<void> {
    if (vibratePattern && typeof navigator !== "undefined" && navigator.vibrate) {
      try {
        navigator.vibrate(vibratePattern);
      } catch {
      }
    }
    if (this.muted || this.volume <= 0) return;
    const ctx = this.getContext();
    if (!ctx) return;

    let buffer = this.buffers.get(file);
    if (!buffer) {
      try {
        const res = await fetch(file);
        if (!res.ok) return;
        buffer = await ctx.decodeAudioData(await res.arrayBuffer());
        this.buffers.set(file, buffer);
      } catch {
        return;
      }
    }

    this.stopCurrent();
    const source = ctx.createBufferSource();
    const gain = ctx.createGain();
    source.buffer = buffer;

    const now = ctx.currentTime;
    const dur = buffer.duration;
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(this.volume, now + Math.min(0.03, dur * 0.2));
    if (dur > 0.06) {
      gain.gain.setValueAtTime(this.volume, now + dur - 0.03);
      gain.gain.linearRampToValueAtTime(0.001, now + dur);
    }

    source.connect(gain);
    gain.connect(ctx.destination);
    source.onended = () => {
      if (this.currentSource === source) {
        this.currentSource = null;
      }
    };
    this.currentSource = source;
    source.start(now);
  }

  playCategory(category: SoundCategory, vibratePattern?: number[]): void {
    const selectedId = this.selections[category];
    const option =
      SOUND_OPTIONS[category].find((o) => o.id === selectedId) ?? SOUND_OPTIONS[category][0];
    if (category === "sos") {
      this.acknowledgeCritical();
      void this.playFile(option.file, vibratePattern ?? [400, 100, 400]);
      if (typeof window !== "undefined") {
        this.criticalTimer = window.setInterval(() => {
          void this.playFile(option.file, vibratePattern ?? [400, 100, 400]);
        }, 2500);
      }
      return;
    }
    if (this.criticalTimer !== null) {
      return;
    }
    void this.playFile(option.file, vibratePattern);
  }

  acknowledgeCritical(): void {
    if (this.criticalTimer !== null && typeof window !== "undefined") {
      window.clearInterval(this.criticalTimer);
      this.criticalTimer = null;
    }
    this.stopCurrent();
  }
}

export const audioManager = new AudioManager();
