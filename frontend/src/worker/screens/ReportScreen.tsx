import { Camera, CheckCircle2, FileWarning } from "lucide-react";
import { useRef, useState } from "react";

import type { PublicConfig } from "../../api/types";
import { Button, Panel, PanelHeader } from "../../ui";

export interface SubmittedHazardReport {
  id: string;
  hazardType: string;
  note: string;
  ts: string;
  offline: boolean;
}

interface ReportScreenProps {
  config: PublicConfig;
  offline: boolean;
  recentReports: SubmittedHazardReport[];
  onSubmitReport: (hazardType: string, note: string, photoRef?: string) => void;
}

const MAX_NOTE_LENGTH = 240;

export function ReportScreen({
  config,
  offline,
  recentReports,
  onSubmitReport,
}: ReportScreenProps) {
  const hazardTypes = config.mobile.hazard_types;
  const [selectedType, setSelectedType] = useState<string>(hazardTypes[0]?.id ?? "");
  const [note, setNote] = useState("");
  const [photoRef, setPhotoRef] = useState<string | undefined>(undefined);
  const [submitted, setSubmitted] = useState(false);
  const fileRef = useRef<HTMLInputElement | null>(null);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedType) {
      return;
    }
    onSubmitReport(selectedType, note.trim(), photoRef);
    setNote("");
    setPhotoRef(undefined);
    setSubmitted(true);
  };

  return (
    <div className="space-y-3">
      <Panel>
        <PanelHeader title="Report Site Hazard" />
        {submitted ? (
          <div className="mt-3 space-y-3 text-center text-xs">
            <CheckCircle2 className="mx-auto h-10 w-10 text-emerald-400" />
            <div className="text-sm font-semibold text-text-primary">
              {offline ? "Hazard report queued (offline)" : "Hazard report sent"}
            </div>
            <Button
              variant="primary"
              className="min-h-[44px] w-full justify-center"
              onClick={() => setSubmitted(false)}
            >
              Report another hazard
            </Button>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="mt-3 space-y-3 text-xs">
            <div className="grid grid-cols-2 gap-2">
              {hazardTypes.map((ht) => (
                <button
                  key={ht.id}
                  type="button"
                  onClick={() => setSelectedType(ht.id)}
                  className={`min-h-[48px] rounded-control border px-2.5 py-2 text-left font-medium transition-colors ${
                    selectedType === ht.id
                      ? "border-accent bg-accent/15 text-text-primary"
                      : "border-border-subtle bg-surface-2 text-text-secondary"
                  }`}
                >
                  {ht.label}
                </button>
              ))}
            </div>

            <label className="block">
              <span className="mb-1 flex justify-between text-text-secondary">
                <span>Note (optional)</span>
                <span className="font-mono text-[11px] text-text-muted">
                  {note.length}/{MAX_NOTE_LENGTH}
                </span>
              </span>
              <textarea
                rows={3}
                maxLength={MAX_NOTE_LENGTH}
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="Describe location or details..."
                className="w-full rounded-control border border-border-subtle bg-surface-2 p-2.5 text-sm text-text-primary focus:border-accent focus:outline-none"
              />
            </label>

            <div>
              <input
                ref={fileRef}
                type="file"
                accept="image/*"
                capture="environment"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) {
                    setPhotoRef(`photo:${f.name}`);
                  }
                  e.target.value = "";
                }}
              />
              <Button
                type="button"
                variant="secondary"
                size="sm"
                className="min-h-[44px] w-full justify-center"
                onClick={() => fileRef.current?.click()}
              >
                <Camera className="h-4 w-4" />
                <span>{photoRef ? `Attached (${photoRef})` : "Attach photo reference"}</span>
              </Button>
              <div className="mt-1 text-[11px] text-text-muted">
                Note: stores a text reference only; full photo upload is out of scope.
              </div>
            </div>

            <Button
              type="submit"
              variant="primary"
              disabled={!selectedType}
              className="min-h-[48px] w-full justify-center text-sm"
            >
              <FileWarning className="h-4 w-4" />
              <span>Submit Hazard Report</span>
            </Button>
          </form>
        )}
      </Panel>

      {recentReports.length > 0 && (
        <Panel>
          <PanelHeader title="Recent Reports (This Session)" />
          <div className="mt-2 space-y-1.5 text-xs">
            {recentReports.map((r) => (
              <div
                key={r.id}
                className="rounded-control border border-border-subtle bg-surface-2 px-2.5 py-2"
              >
                <div className="flex justify-between font-medium text-text-primary">
                  <span>{r.hazardType}</span>
                  <span className="font-mono text-[11px] text-text-muted">
                    {new Date(r.ts).toLocaleTimeString()}
                  </span>
                </div>
                {r.note && <div className="mt-0.5 text-text-secondary">{r.note}</div>}
              </div>
            ))}
          </div>
        </Panel>
      )}
    </div>
  );
}
