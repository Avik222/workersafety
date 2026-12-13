import { Camera, CheckCircle2, HardHat, Loader2, RefreshCw, Shirt } from "lucide-react";
import { useRef, useState } from "react";

import type { PublicConfig } from "../../api/types";
import { Badge, Button, Panel, PanelHeader } from "../../ui";
import { postMobilePpeScan, type MobilePpeScanResponse } from "../api/client";
import { downscaleImageFile } from "../imageDownscale";

interface PpeCheckCardProps {
  config: PublicConfig;
  token: string;
  onSelfReport: (helmetOn: boolean, vestOn: boolean) => void;
  onScanCompleted: (passed: boolean) => void;
}

export function PpeCheckCard({
  config,
  token,
  onSelfReport,
  onScanCompleted,
}: PpeCheckCardProps) {
  const [helmetOn, setHelmetOn] = useState(true);
  const [vestOn, setVestOn] = useState(true);
  const [scanning, setScanning] = useState(false);
  const [scanResult, setScanResult] = useState<MobilePpeScanResponse | null>(null);
  const [scanError, setScanError] = useState<string | null>(null);
  const [readyForShift, setReadyForShift] = useState<boolean | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);

  const handleChecklistSubmit = () => {
    const passed =
      (!config.mobile.ppe_check.require_helmet || helmetOn) &&
      (!config.mobile.ppe_check.require_vest || vestOn);
    setReadyForShift(passed);
    onSelfReport(helmetOn, vestOn);
  };

  const handleFile = async (file: File) => {
    setScanning(true);
    setScanError(null);
    try {
      const scaled = await downscaleImageFile(file, 960);
      const res = await postMobilePpeScan(token, scaled);
      setScanResult(res);
      setReadyForShift(res.passed);
      onScanCompleted(res.passed);
    } catch (err) {
      setScanError(err instanceof Error ? err.message : "PPE scan failed");
    } finally {
      setScanning(false);
    }
  };

  return (
    <Panel>
      <PanelHeader
        title="PPE Self-Check"
        actions={
          readyForShift !== null ? (
            <Badge variant="level" level={readyForShift ? "LOW" : "HIGH"}>
              {readyForShift ? "Ready for shift" : "Fix PPE"}
            </Badge>
          ) : null
        }
      />

      <div className="mt-2 space-y-2.5 text-xs">
        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => setHelmetOn((v) => !v)}
            className={`flex min-h-[44px] items-center justify-center gap-1.5 rounded-control border px-2 ${
              helmetOn
                ? "border-emerald-500/50 bg-emerald-950/30 text-emerald-200"
                : "border-red-500/50 bg-red-950/30 text-red-200"
            }`}
          >
            <HardHat className="h-4 w-4" />
            <span>{helmetOn ? "Helmet: On" : "Helmet: Missing"}</span>
          </button>
          <button
            type="button"
            onClick={() => setVestOn((v) => !v)}
            className={`flex min-h-[44px] items-center justify-center gap-1.5 rounded-control border px-2 ${
              vestOn
                ? "border-emerald-500/50 bg-emerald-950/30 text-emerald-200"
                : "border-red-500/50 bg-red-950/30 text-red-200"
            }`}
          >
            <Shirt className="h-4 w-4" />
            <span>{vestOn ? "Vest: On" : "Vest: Missing"}</span>
          </button>
        </div>

        <div className="flex flex-wrap gap-2">
          <Button
            variant="secondary"
            size="sm"
            className="min-h-[44px] flex-1 justify-center"
            onClick={handleChecklistSubmit}
          >
            <CheckCircle2 className="h-4 w-4" />
            <span>Confirm checklist</span>
          </Button>

          {config.mobile.ppe_check.use_vision_scan && (
            <>
              <input
                ref={fileRef}
                type="file"
                accept="image/*"
                capture="environment"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) {
                    void handleFile(file);
                  }
                  e.target.value = "";
                }}
              />
              <Button
                variant="primary"
                size="sm"
                disabled={scanning}
                className="min-h-[44px] flex-1 justify-center"
                onClick={() => fileRef.current?.click()}
              >
                {scanning ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Camera className="h-4 w-4" />
                )}
                <span>{scanning ? "Scanning..." : "Scan with camera"}</span>
              </Button>
            </>
          )}
        </div>

        {scanResult && (
          <div className="rounded-control border border-border-subtle bg-surface-2 p-2.5">
            <div className="font-medium text-text-primary">{scanResult.message}</div>
            <div className="mt-1 text-[11px] text-text-muted">
              Helmet: {scanResult.helmet} · Vest: {scanResult.vest}
              {(scanResult.helmet === "unknown" || scanResult.vest === "unknown") &&
                " (unknown means the model could not verify with certainty)"}
            </div>
            <Button
              variant="ghost"
              size="sm"
              className="mt-1.5"
              onClick={() => fileRef.current?.click()}
            >
              <RefreshCw className="h-3.5 w-3.5" />
              <span>Retake</span>
            </Button>
          </div>
        )}

        {scanError && (
          <div className="rounded-control border border-red-500/40 bg-red-950/40 px-2.5 py-2 text-red-200">
            {scanError}
          </div>
        )}
      </div>
    </Panel>
  );
}
