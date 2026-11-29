import { useEffect, useReducer, useRef, useState } from "react";
import {
  AlertTriangle,
  Check,
  Cpu,
  Download,
  Eye,
  Loader2,
  PenTool,
  Play,
  Trash2,
  Undo2,
  Upload,
  X,
} from "lucide-react";

import { getVisionStatus, scanImage, warmupVision } from "../api/client";
import { usePublicConfig } from "../api/stream";
import type { ScanResult, VisionStatus } from "../api/types";
import { ResultsPanel } from "../scanner/ResultsPanel";
import { ZoneCanvas } from "../scanner/ZoneCanvas";
import {
  formatScanError,
  renderAnnotatedExport,
  type OverlayLayers,
} from "../scanner/overlays";
import {
  createZoneDrawingState,
  zoneDrawingReducer,
} from "../scanner/zoneReducer";

export function ScannerView() {
  const { config, loading, error: configError } = usePublicConfig();
  const [visionStatus, setVisionStatus] = useState<VisionStatus | null>(null);
  const [warmingUp, setWarmingUp] = useState(false);

  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [imageUrl, setImageUrl] = useState<string | null>(null);
  const [imageEl, setImageEl] = useState<HTMLImageElement | null>(null);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [dragOver, setDragOver] = useState(false);

  const [mode, setMode] = useState<"draw" | "view">("draw");
  const [layers, setLayers] = useState<OverlayLayers>({
    persons: true,
    ppe: true,
    violations: true,
    zones: true,
  });

  const [conf, setConf] = useState<number>(0.35);
  const [logIncidents, setLogIncidents] = useState<boolean>(false);
  const [scanning, setScanning] = useState<boolean>(false);
  const [elapsedMs, setElapsedMs] = useState<number>(0);
  const [scanResult, setScanResult] = useState<ScanResult | null>(null);
  const [scanError, setScanError] = useState<string | null>(null);
  const [selectedPersonId, setSelectedPersonId] = useState<number | null>(null);

  const [zoneState, dispatchZone] = useReducer(
    zoneDrawingReducer,
    { maxZones: 8, maxPointsPerZone: 64 },
    (init) => createZoneDrawingState(init.maxZones, init.maxPointsPerZone)
  );

  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!config) return;
    setConf(config.vision.conf_default);
    dispatchZone({
      type: "set_limits",
      maxZones: config.vision.max_zones,
      maxPointsPerZone: config.vision.max_points_per_zone,
    });
  }, [config]);

  useEffect(() => {
    let cancelled = false;
    getVisionStatus()
      .then((status) => {
        if (!cancelled) setVisionStatus(status);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.target instanceof HTMLInputElement) return;
      if (event.key === "Escape") {
        dispatchZone({ type: "cancel_draft" });
      } else if (event.key === "Backspace") {
        dispatchZone({ type: "undo_vertex" });
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  useEffect(() => {
    if (!scanning) return;
    const start = performance.now();
    setElapsedMs(0);
    const id = window.setInterval(() => {
      setElapsedMs(performance.now() - start);
    }, 100);
    return () => window.clearInterval(id);
  }, [scanning]);

  const handleFileAccepted = (file: File) => {
    if (!config) return;
    const allowed = config.vision.allowed_types;
    if (!allowed.includes(file.type)) {
      setUploadError(
        `Unsupported file type (${file.type || "unknown"}). Allowed: ${allowed.join(", ")}`
      );
      return;
    }
    const maxBytes = config.vision.max_upload_mb * 1024 * 1024;
    if (file.size > maxBytes) {
      setUploadError(
        `File is too large (${(file.size / (1024 * 1024)).toFixed(1)} MB). Max ${config.vision.max_upload_mb} MB.`
      );
      return;
    }
    setUploadError(null);
    setScanError(null);
    setScanResult(null);
    setSelectedPersonId(null);

    if (imageUrl) {
      URL.revokeObjectURL(imageUrl);
    }
    const nextUrl = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => setImageEl(img);
    img.src = nextUrl;

    setSelectedFile(file);
    setImageUrl(nextUrl);
  };

  useEffect(() => {
    const onPaste = (event: ClipboardEvent) => {
      const items = event.clipboardData?.items;
      if (!items) return;
      for (const item of items) {
        if (item.type.startsWith("image/")) {
          const file = item.getAsFile();
          if (file) {
            handleFileAccepted(file);
            break;
          }
        }
      }
    };
    window.addEventListener("paste", onPaste);
    return () => window.removeEventListener("paste", onPaste);
  });

  useEffect(() => {
    return () => {
      if (imageUrl) URL.revokeObjectURL(imageUrl);
    };
  }, [imageUrl]);

  const handleWarmup = async () => {
    setWarmingUp(true);
    try {
      const status = await warmupVision();
      setVisionStatus(status);
    } catch (err) {
      setScanError(formatScanError(err));
    } finally {
      setWarmingUp(false);
    }
  };

  const handleRunScan = async () => {
    if (!selectedFile) return;
    setScanning(true);
    setScanError(null);
    setSelectedPersonId(null);
    try {
      const res = await scanImage(
        selectedFile,
        zoneState.zones,
        conf,
        logIncidents
      );
      setScanResult(res);
      const updatedStatus = await getVisionStatus().catch(() => null);
      if (updatedStatus) setVisionStatus(updatedStatus);
    } catch (err) {
      setScanError(formatScanError(err));
    } finally {
      setScanning(false);
    }
  };

  const handleExport = () => {
    if (!imageEl) return;
    const canvas = renderAnnotatedExport(
      imageEl,
      zoneState.zones,
      scanResult,
      layers
    );
    const link = document.createElement("a");
    link.download = `wsrms-scan-${Date.now()}.png`;
    link.href = canvas.toDataURL("image/png");
    link.click();
  };

  const handleClearAll = () => {
    if (imageUrl) URL.revokeObjectURL(imageUrl);
    setSelectedFile(null);
    setImageUrl(null);
    setImageEl(null);
    setUploadError(null);
    setScanResult(null);
    setScanError(null);
    setSelectedPersonId(null);
    dispatchZone({ type: "clear_all" });
  };

  if (loading) {
    return (
      <div className="flex h-96 items-center justify-center text-sm font-mono text-cyan-300">
        Loading Vision Scanner configuration...
      </div>
    );
  }

  if (configError || !config) {
    return (
      <div className="flex h-96 items-center justify-center text-sm font-mono text-rose-300">
        Failed to load configuration: {configError ?? "Unknown error"}
      </div>
    );
  }

  const showFallbackWarning =
    visionStatus !== null &&
    (visionStatus.is_fallback ||
      (visionStatus.state === "loaded" && !visionStatus.ppe_capable));

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-800 bg-slate-900/80 px-3 py-2.5">
        <div className="flex flex-wrap items-center gap-2 text-xs font-mono">
          <Cpu className="h-4 w-4 text-cyan-400" />
          <span className="text-slate-300">Vision Model:</span>
          <span className="rounded border border-slate-700 bg-slate-950 px-2 py-0.5 text-cyan-200">
            {visionStatus?.state ?? "not_loaded"}
          </span>
          {visionStatus?.repo_id && (
            <span className="text-slate-400">{visionStatus.repo_id}</span>
          )}
        </div>

        <div className="flex items-center gap-2">
          <span className="text-[11px] text-slate-400">
            First scan may take longer while model weights download.
          </span>
          <button
            type="button"
            disabled={warmingUp}
            onClick={() => void handleWarmup()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-cyan-500/50 bg-cyan-950/60 px-3 py-1 text-xs font-medium text-cyan-200 hover:bg-cyan-900/60 disabled:opacity-50"
          >
            {warmingUp && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
            <span>{warmingUp ? "Warming up..." : "Warm up model"}</span>
          </button>
        </div>
      </div>

      {showFallbackWarning && (
        <div className="flex items-center gap-2 rounded-xl border border-amber-500/50 bg-amber-950/50 px-3 py-2 text-xs text-amber-200">
          <AlertTriangle className="h-4 w-4 shrink-0 text-amber-400" />
          <span>
            {visionStatus.message ??
              "Using person-only fallback model. Helmet and vest status will be reported as unknown."}
          </span>
        </div>
      )}

      <div className="grid grid-cols-1 gap-3 lg:grid-cols-[minmax(0,1fr)_360px]">
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-800 bg-slate-900/80 p-3">
            <div className="flex flex-wrap items-center gap-2">
              <input
                ref={fileInputRef}
                type="file"
                accept={config.vision.allowed_types.join(",")}
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) handleFileAccepted(file);
                }}
                className="hidden"
              />
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 rounded-lg border border-cyan-400/50 bg-cyan-500/20 px-3 py-1.5 text-xs font-semibold text-cyan-100 hover:bg-cyan-500/30"
              >
                <Upload className="h-3.5 w-3.5" />
                <span>Upload photo</span>
              </button>

              <button
                type="button"
                onClick={() => setMode("draw")}
                className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs ${
                  mode === "draw"
                    ? "border-rose-400 bg-rose-500/20 text-rose-100"
                    : "border-slate-700 bg-slate-800 text-slate-300"
                }`}
              >
                <PenTool className="h-3.5 w-3.5" />
                <span>Draw zone</span>
              </button>

              <button
                type="button"
                onClick={() => setMode("view")}
                className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs ${
                  mode === "view"
                    ? "border-cyan-400 bg-cyan-500/20 text-cyan-100"
                    : "border-slate-700 bg-slate-800 text-slate-300"
                }`}
              >
                <Eye className="h-3.5 w-3.5" />
                <span>View</span>
              </button>

              {zoneState.draftPoints.length > 0 && (
                <>
                  <button
                    type="button"
                    onClick={() => dispatchZone({ type: "undo_vertex" })}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-800 px-2 py-1.5 text-xs text-slate-200"
                  >
                    <Undo2 className="h-3.5 w-3.5" />
                    <span>Undo</span>
                  </button>
                  <button
                    type="button"
                    disabled={zoneState.draftPoints.length < 3}
                    onClick={() => dispatchZone({ type: "close_zone" })}
                    className="inline-flex items-center gap-1 rounded-lg border border-emerald-500/50 bg-emerald-950/60 px-2 py-1.5 text-xs text-emerald-200 disabled:opacity-40"
                  >
                    <Check className="h-3.5 w-3.5" />
                    <span>Close zone</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => dispatchZone({ type: "cancel_draft" })}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-800 px-2 py-1.5 text-xs text-slate-300"
                  >
                    <X className="h-3.5 w-3.5" />
                    <span>Cancel</span>
                  </button>
                </>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-mono">
              {(["persons", "ppe", "violations", "zones"] as const).map((key) => (
                <button
                  key={key}
                  type="button"
                  onClick={() =>
                    setLayers((prev) => ({ ...prev, [key]: !prev[key] }))
                  }
                  className={`rounded-full border px-2 py-0.5 capitalize ${
                    layers[key]
                      ? "border-cyan-400/60 bg-cyan-500/20 text-cyan-200"
                      : "border-slate-700 bg-slate-800 text-slate-400"
                  }`}
                >
                  {key}
                </button>
              ))}
            </div>
          </div>

          {uploadError && (
            <div className="rounded-lg border border-rose-500/50 bg-rose-950/50 px-3 py-2 text-xs text-rose-200">
              {uploadError}
            </div>
          )}

          {zoneState.notice && (
            <div className="rounded-lg border border-amber-500/50 bg-amber-950/50 px-3 py-1.5 text-xs text-amber-200">
              {zoneState.notice}
            </div>
          )}

          {imageUrl ? (
            <ZoneCanvas
              imageUrl={imageUrl}
              imageElement={imageEl}
              mode={mode}
              zones={zoneState.zones}
              draftPoints={zoneState.draftPoints}
              scanResult={scanResult}
              layers={layers}
              highlightedPersonId={selectedPersonId}
              onAddVertex={(pt) => dispatchZone({ type: "add_vertex", point: pt })}
              onCloseZone={() => dispatchZone({ type: "close_zone" })}
            />
          ) : (
            <div
              onDragOver={(e) => {
                e.preventDefault();
                setDragOver(true);
              }}
              onDragLeave={() => setDragOver(false)}
              onDrop={(e) => {
                e.preventDefault();
                setDragOver(false);
                const file = e.dataTransfer.files?.[0];
                if (file) handleFileAccepted(file);
              }}
              className={`flex h-[440px] flex-col items-center justify-center rounded-xl border-2 border-dashed p-6 text-center transition ${
                dragOver
                  ? "border-cyan-400 bg-cyan-950/30"
                  : "border-slate-700 bg-slate-900/50"
              }`}
            >
              <Upload className="mb-2 h-8 w-8 text-cyan-400" />
              <p className="text-sm font-medium text-slate-200">
                Drop a construction photo here, click Upload, or paste from clipboard
              </p>
              <p className="mt-1 text-xs font-mono text-slate-400">
                Allowed: {config.vision.allowed_types.join(", ")} (max{" "}
                {config.vision.max_upload_mb} MB)
              </p>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-800 bg-slate-900/80 p-3">
            <div className="flex flex-wrap items-center gap-4">
              <label className="flex items-center gap-2 text-xs text-slate-200">
                <span>Confidence:</span>
                <input
                  type="range"
                  min={config.vision.conf_range.min}
                  max={config.vision.conf_range.max}
                  step={config.vision.conf_range.step}
                  value={conf}
                  onChange={(e) => setConf(Number(e.target.value))}
                  className="w-28 accent-cyan-400"
                />
                <span className="font-mono text-cyan-300">{conf.toFixed(2)}</span>
              </label>

              <label className="flex items-center gap-1.5 text-xs text-slate-200 cursor-pointer">
                <input
                  type="checkbox"
                  checked={logIncidents}
                  onChange={(e) => setLogIncidents(e.target.checked)}
                  className="accent-cyan-400"
                />
                <span>Log violations to incident log</span>
              </label>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={!selectedFile || scanning}
                onClick={() => void handleRunScan()}
                className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-400/60 bg-emerald-600/80 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-emerald-500 disabled:opacity-40"
              >
                {scanning ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Play className="h-3.5 w-3.5" />
                )}
                <span>
                  {scanning
                    ? `Scanning (${(elapsedMs / 1000).toFixed(1)}s)...`
                    : "Run scan"}
                </span>
              </button>

              <button
                type="button"
                disabled={!imageEl}
                onClick={handleExport}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs text-slate-200 hover:border-cyan-500/60 disabled:opacity-40"
              >
                <Download className="h-3.5 w-3.5" />
                <span>Export annotated image</span>
              </button>

              <button
                type="button"
                onClick={handleClearAll}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-800 px-2.5 py-1.5 text-xs text-slate-300 hover:border-rose-500/60"
              >
                <Trash2 className="h-3.5 w-3.5" />
                <span>Clear all</span>
              </button>
            </div>
          </div>

          {zoneState.zones.length > 0 && (
            <div className="rounded-xl border border-slate-800 bg-slate-900/80 p-3">
              <div className="mb-2 text-xs font-semibold uppercase tracking-wider text-slate-200">
                Drawn danger zones ({zoneState.zones.length} / {config.vision.max_zones})
              </div>
              <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                {zoneState.zones.map((zone) => (
                  <div
                    key={zone.id}
                    className="flex items-center gap-1.5 rounded-lg border border-slate-800 bg-slate-950/70 px-2 py-1"
                  >
                    <input
                      type="text"
                      value={zone.name}
                      onChange={(e) =>
                        dispatchZone({
                          type: "rename_zone",
                          id: zone.id,
                          name: e.target.value,
                        })
                      }
                      className="min-w-0 flex-1 bg-transparent text-xs text-slate-100 focus:outline-none"
                    />
                    <span className="text-[10px] font-mono text-slate-500">
                      {zone.points.length}pts
                    </span>
                    <button
                      type="button"
                      aria-label={`Delete ${zone.name}`}
                      onClick={() =>
                        dispatchZone({ type: "delete_zone", id: zone.id })
                      }
                      className="rounded p-1 text-slate-400 hover:text-rose-400"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        <aside>
          <ResultsPanel
            result={scanResult}
            error={scanError}
            selectedPersonId={selectedPersonId}
            onSelectPerson={setSelectedPersonId}
            logIncidentsRequested={logIncidents}
          />
        </aside>
      </div>
    </div>
  );
}
