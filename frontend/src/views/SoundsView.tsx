import { Volume2, VolumeX } from "lucide-react";
import { useEffect, useState } from "react";

import {
  audioManager,
  SOUND_CATEGORIES,
  SOUND_OPTIONS,
  type SoundCategory,
} from "../lib/audioManager";
import { Button, Panel, PanelHeader, Slider } from "../ui";

export function SoundsView() {
  const [volume, setVolume] = useState(() => audioManager.getVolume());
  const [muted, setMuted] = useState(() => audioManager.isMuted());
  const [selections, setSelections] = useState<Record<SoundCategory, string>>(() => ({
    notification: audioManager.getSelection("notification"),
    warning: audioManager.getSelection("warning"),
    danger: audioManager.getSelection("danger"),
    sos: audioManager.getSelection("sos"),
    broadcast: audioManager.getSelection("broadcast"),
    paired: audioManager.getSelection("paired"),
    acknowledged: audioManager.getSelection("acknowledged"),
  }));

  useEffect(() => {
    void audioManager.preloadAll();
  }, []);

  const handleVolume = (next: number) => {
    setVolume(next);
    audioManager.setVolume(next);
  };

  const handleMute = () => {
    const next = !muted;
    setMuted(next);
    audioManager.setMuted(next);
  };

  const handleSelect = (cat: SoundCategory, optionId: string, file: string) => {
    audioManager.unlock();
    audioManager.setSelection(cat, optionId);
    setSelections((prev) => ({ ...prev, [cat]: optionId }));
    void audioManager.playFile(file);
  };

  return (
    <div className="mx-auto max-w-4xl space-y-5 p-6">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-border-subtle pb-4">
        <div>
          <h1 className="text-xl font-semibold text-text-primary">Sound Audition</h1>
          <p className="text-xs text-text-muted">
            CC0 sounds from Kenney (OpenGameArt). Click any option to preview and select it.
          </p>
        </div>
        <div className="flex items-center gap-3">
          <Button variant="secondary" onClick={handleMute}>
            {muted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
            <span>{muted ? "Muted" : "Unmuted"}</span>
          </Button>
          <div className="w-32">
            <Slider
              min={0}
              max={1}
              step={0.05}
              value={volume}
              onChange={(e) => handleVolume(Number(e.target.value))}
            />
          </div>
          <Button variant="secondary" onClick={() => audioManager.acknowledgeCritical()}>
            Stop Critical
          </Button>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        {SOUND_CATEGORIES.map((cat) => (
          <Panel key={cat.id}>
            <PanelHeader title={cat.label} />
            <div className="space-y-2 p-3">
              {SOUND_OPTIONS[cat.id].map((opt) => {
                const selected = selections[cat.id] === opt.id;
                return (
                  <div
                    key={opt.id}
                    className={`flex items-center justify-between rounded-control border px-3 py-2 text-xs ${
                      selected
                        ? "border-accent bg-accent/10 text-text-primary"
                        : "border-border-subtle bg-surface-2/50 text-text-secondary"
                    }`}
                  >
                    <span>{opt.label}</span>
                    <Button
                      variant={selected ? "primary" : "secondary"}
                      onClick={() => handleSelect(cat.id, opt.id, opt.file)}
                    >
                      {selected ? "Selected · Play" : "Play & Pick"}
                    </Button>
                  </div>
                );
              })}
            </div>
          </Panel>
        ))}
      </div>
    </div>
  );
}
