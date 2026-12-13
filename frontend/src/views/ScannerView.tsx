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
import { VideoModeSection } from "../scanner/VideoModeSection";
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
import { Button, Panel, PanelHeader, Skeleton, Slider, Toggle } from "../ui";

export function ScannerView() {
  const { config, loading, error: configError } = usePublicConfig();
  const [visionStatus, setVisionStatus] = useState<VisionStatus | null>(null);
  const [showPipelinePopover, setShowPipelinePopover] = useState(false);
  const [warmingUp, setWarmingUp] = useState(false);

  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [imageUrl, setImageUrl] = useState<string | null>(null);
  const [imageEl, setImageEl] = useState<HTMLImageElement | null>(null);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [dragOver, setDragOver] = useState(false);

  const [scannerTab, setScannerTab] = useState<"photo" | "video">("photo");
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
      <div className="grid grid-cols-1 gap-3 lg:grid-cols-[minmax(0,1fr)_380px]">
        <Skeleton className="h-[52dvh]" />
        <Skeleton className="h-64" />
      </div>
    );
  }

  if (configError || !config) {
    return (
      <Panel className="border-level-critical/40 bg-level-critical-bg text-body font-mono text-level-critical-fg">
        Failed to load configuration: {configError ?? "Unknown error"}
      </Panel>
    );
  }

  const showFallbackWarning =
    visionStatus !== null &&
    (visionStatus.is_fallback ||
      (visionStatus.state === "loaded" && !visionStatus.ppe_capable));

  return (
    <div className="space-y-3">
      <Panel className="relative flex flex-wrap items-center justify-between gap-3 py-2.5">
        <div className="flex flex-wrap items-center gap-2 text-label font-mono">
          <Cpu className="h-4 w-4 text-accent" />
          <span className="text-text-secondary">Vision Model:</span>
          <button
            type="button"
            onClick={() => setShowPipelinePopover((v) => !v)}
            aria-expanded={showPipelinePopover}
            className="touch-target inline-flex items-center gap-1 rounded border border-accent/50 bg-accent-strong/20 px-2 py-0.5 text-label font-mono font-semibold text-text-primary hover:border-accent"
          >
            <span>{visionStatus?.state ?? "not_loaded"}</span>
          </button>
          {visionStatus?.repo_id && (
            <span className="break-all text-text-muted">{visionStatus.repo_id}</span>
          )}
        </div>

        {showPipelinePopover && (
          <div className="absolute left-3 top-full z-30 mt-1 w-80 max-w-[90vw] rounded-panel border border-border-strong bg-surface-1 p-3 text-label font-mono shadow-panel">
            <div className="mb-1.5 flex items-center justify-between">
              <span className="font-semibold text-text-primary">Two-Stage Pipeline</span>
              <button
                type="button"
                onClick={() => setShowPipelinePopover(false)}
                className="text-text-muted hover:text-text-primary"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
            <div className="space-y-1.5 text-text-secondary">
              <div className="rounded border border-border-subtle bg-surface-2/80 p-1.5">
                <div className="text-text-muted">Person Detector</div>
                <div className="break-all text-text-primary">
                  {visionStatus?.pipeline?.person_detector.repo_id ?? "--"} (
                  {visionStatus?.pipeline?.person_detector.state ?? "not_loaded"})
                </div>
              </div>
              <div className="rounded border border-border-subtle bg-surface-2/80 p-1.5">
                <div className="text-text-muted">PPE Detector</div>
                <div className="break-all text-text-primary">
                  {visionStatus?.pipeline?.ppe_detector.repo_id ?? "--"} (
                  {visionStatus?.pipeline?.ppe_detector.state ?? "not_loaded"})
                </div>
              </div>
            </div>
          </div>
        )}

        <div className="flex flex-wrap items-center gap-2">
          <span className="text-label text-text-muted">
            First scan may take longer while model weights download.
          </span>
          <Button
            variant="primary"
            size="sm"
            disabled={warmingUp}
            onClick={() => void handleWarmup()}
          >
            {warmingUp && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
            <span>{warmingUp ? "Warming up..." : "Warm up model"}</span>
          </Button>
        </div>
      </Panel>

      {showFallbackWarning && (
        <div className="flex items-start sm:items-center gap-2 rounded-panel border border-level-moderate/50 bg-level-moderate-bg px-3 py-2 text-body text-level-moderate-fg">
          <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5 sm:mt-0" />
          <span>
            {visionStatus.message ??
              "Using person-only fallback model. Helmet and vest status will be reported as unknown."}
          </span>
        </div>
      )}

      <div className="inline-flex rounded-control border border-border-subtle bg-surface-1 p-0.5">
        <button
          type="button"
          onClick={() => setScannerTab("photo")}
          className={`rounded-control px-3 py-1.5 text-xs font-medium transition-colors ${
            scannerTab === "photo"
              ? "bg-accent text-slate-950"
              : "text-text-secondary hover:text-text-primary"
          }`}
        >
          Photo
        </button>
        <button
          type="button"
          onClick={() => setScannerTab("video")}
          className={`rounded-control px-3 py-1.5 text-xs font-medium transition-colors ${
            scannerTab === "video"
              ? "bg-accent text-slate-950"
              : "text-text-secondary hover:text-text-primary"
          }`}
        >
          Video
        </button>
      </div>

      <div className={scannerTab === "photo" ? "block" : "hidden"}>
      <div className="grid grid-cols-1 gap-3 lg:grid-cols-[minmax(0,1fr)_380px]">
        <div className="space-y-3 min-w-0">
          <Panel className="flex flex-wrap items-center justify-between gap-2">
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
              <Button
                variant="primary"
                size="md"
                onClick={() => fileInputRef.current?.click()}
              >
                <Upload className="h-3.5 w-3.5" />
                <span>Upload photo</span>
              </Button>

              <Toggle
                pressed={mode === "draw"}
                activeTone="danger"
                onToggle={() => setMode("draw")}
              >
                <PenTool className="h-3.5 w-3.5" />
                <span>Draw zone</span>
              </Toggle>

              <Toggle
                pressed={mode === "view"}
                activeTone="accent"
                onToggle={() => setMode("view")}
              >
                <Eye className="h-3.5 w-3.5" />
                <span>View</span>
              </Toggle>

              {zoneState.draftPoints.length > 0 && (
                <>
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => dispatchZone({ type: "undo_vertex" })}
                  >
                    <Undo2 className="h-3.5 w-3.5" />
                    <span>Undo</span>
                  </Button>
                  <Button
                    variant="primary"
                    size="sm"
                    disabled={zoneState.draftPoints.length < 3}
                    onClick={() => dispatchZone({ type: "close_zone" })}
                  >
                    <Check className="h-3.5 w-3.5" />
                    <span>Close zone</span>
                  </Button>
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => dispatchZone({ type: "cancel_draft" })}
                  >
                    <X className="h-3.5 w-3.5" />
                    <span>Cancel</span>
                  </Button>
                </>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              {(["persons", "ppe", "violations", "zones"] as const).map((key) => (
                <Toggle
                  key={key}
                  pressed={layers[key]}
                  onToggle={() =>
                    setLayers((prev) => ({ ...prev, [key]: !prev[key] }))
                  }
                  className="rounded-full px-2.5 py-0.5 font-mono text-label capitalize"
                >
                  {key}
                </Toggle>
              ))}
            </div>
          </Panel>

          {uploadError && (
            <div className="rounded-control border border-level-critical/60 bg-level-critical-bg px-3 py-2 text-body text-level-critical-fg">
              {uploadError}
            </div>
          )}

          {zoneState.notice && (
            <div className="rounded-control border border-level-moderate/60 bg-level-moderate-bg px-3 py-1.5 text-body text-level-moderate-fg">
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
              className={`flex h-[46dvh] sm:h-[52dvh] lg:h-[calc(100dvh-310px)] min-h-[280px] max-h-[620px] flex-col items-center justify-center rounded-panel border-2 border-dashed p-6 text-center transition ${
                dragOver
                  ? "border-accent bg-accent-strong/15"
                  : "border-border-strong bg-surface-1/60"
              }`}
            >
              <Upload className="mb-2 h-8 w-8 text-accent" />
              <p className="text-sm font-medium text-text-primary">
                Drop a construction photo here, click Upload, or paste from clipboard
              </p>
              <p className="mt-1 text-label font-mono text-text-muted">
                Allowed: {config.vision.allowed_types.join(", ")} (max{" "}
                {config.vision.max_upload_mb} MB)
              </p>
            </div>
          )}

          <Panel className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-4">
              <label className="flex items-center gap-2 text-label text-text-secondary">
                <span>Confidence:</span>
                <div className="w-28">
                  <Slider
                    min={config.vision.conf_range.min}
                    max={config.vision.conf_range.max}
                    step={config.vision.conf_range.step}
                    value={conf}
                    onChange={(e) => setConf(Number(e.target.value))}
                  />
                </div>
                <span className="font-mono text-accent">{conf.toFixed(2)}</span>
              </label>

              <label className="touch-target flex items-center gap-1.5 text-label text-text-secondary cursor-pointer">
                <input
                  type="checkbox"
                  checked={logIncidents}
                  onChange={(e) => setLogIncidents(e.target.checked)}
                  className="accent-cyan-400 h-4 w-4"
                />
                <span>Log violations to incident log</span>
              </label>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <Button
                variant="primary"
                size="md"
                disabled={!selectedFile || scanning}
                onClick={() => void handleRunScan()}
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
              </Button>

              <Button
                variant="secondary"
                size="md"
                disabled={!imageEl}
                onClick={handleExport}
              >
                <Download className="h-3.5 w-3.5" />
                <span>Export annotated image</span>
              </Button>

              <Button variant="secondary" size="md" onClick={handleClearAll}>
                <Trash2 className="h-3.5 w-3.5" />
                <span>Clear all</span>
              </Button>
            </div>
          </Panel>

          {zoneState.zones.length > 0 && (
            <Panel>
              <PanelHeader
                title={`Drawn danger zones (${zoneState.zones.length} / ${config.vision.max_zones})`}
              />
              <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                {zoneState.zones.map((zone) => (
                  <div
                    key={zone.id}
                    className="flex items-center gap-1.5 rounded-control border border-border-subtle bg-surface-2/80 px-2.5 py-1"
                  >
                    <input
                      type="text"
                      aria-label={`Rename ${zone.name}`}
                      value={zone.name}
                      onChange={(e) =>
                        dispatchZone({
                          type: "rename_zone",
                          id: zone.id,
                          name: e.target.value,
                        })
                      }
                      className="min-w-0 flex-1 bg-transparent text-body text-text-primary focus:outline-none"
                    />
                    <span className="text-label font-mono text-text-muted">
                      {zone.points.length}pts
                    </span>
                    <Button
                      variant="ghost"
                      iconOnly
                      aria-label={`Delete ${zone.name}`}
                      onClick={() =>
                        dispatchZone({ type: "delete_zone", id: zone.id })
                      }
                    >
                      <Trash2 className="h-3.5 w-3.5 text-level-critical-fg" />
                    </Button>
                  </div>
                ))}
              </div>
            </Panel>
          )}
        </div>

        <aside className="min-w-0">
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

      <div className={scannerTab === "video" ? "block" : "hidden"}>
        <VideoModeSection
          config={config}
          layers={layers}
          onToggleLayer={(key) =>
            setLayers((prev) => ({ ...prev, [key]: !prev[key] }))
          }
        />
      </div>
    </div>
  );
}
