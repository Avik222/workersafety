import { Film, Loader2, Play, Trash2, Upload, X } from "lucide-react";
import { useEffect, useReducer, useRef, useState } from "react";

import { getDemoClipResult, getDemoClips } from "../api/client";
import type { DemoClipSummary, PublicConfig, VideoResult } from "../api/types";
import { useVideoJob } from "../hooks/useVideoJob";
import { Button, Panel, PanelHeader, Slider, Toggle } from "../ui";
import type { OverlayLayers } from "./overlays";
import { VideoPlayer } from "./VideoPlayer";
import { VideoResultsPanel } from "./VideoResultsPanel";
import { VideoTimeline } from "./VideoTimeline";
import { validateVideoDuration, validateVideoFile } from "./videoUtils";
import { ZoneCanvas } from "./ZoneCanvas";
import { createZoneDrawingState, zoneDrawingReducer } from "./zoneReducer";

interface VideoModeSectionProps {
  config: PublicConfig;
  layers: OverlayLayers;
  onToggleLayer: (key: keyof OverlayLayers) => void;
}

export function VideoModeSection({
  config,
  layers,
  onToggleLayer,
}: VideoModeSectionProps) {
  const videoCfg = config.vision.video;
  const [videoFile, setVideoFile] = useState<File | null>(null);
  const [videoUrl, setVideoUrl] = useState<string | null>(null);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [dragOver, setDragOver] = useState(false);
  const [videoDuration, setVideoDuration] = useState<number>(0);

  const [conf, setConf] = useState<number>(config.vision.conf_default);
  const [sampleFps, setSampleFps] = useState<number>(videoCfg.sample_fps);
  const [logIncidents, setLogIncidents] = useState<boolean>(false);

  const [currentTime, setCurrentTime] = useState(0);
  const [seekTarget, setSeekTarget] = useState<{ t: number; seq: number } | null>(null);

  const [snapshotUrl, setSnapshotUrl] = useState<string | null>(null);
  const [snapshotEl, setSnapshotEl] = useState<HTMLImageElement | null>(null);
  const [demoClips, setDemoClips] = useState<DemoClipSummary[]>([]);
  const [demoResult, setDemoResult] = useState<VideoResult | null>(null);
  const [demoZones, setDemoZones] = useState<PublicConfig["vision"] extends never ? never : import("../api/types").DrawnZone[]>([]);

  const [zoneState, dispatchZone] = useReducer(
    zoneDrawingReducer,
    { maxZones: config.vision.max_zones, maxPoints: config.vision.max_points_per_zone },
    (limits) => createZoneDrawingState(limits.maxZones, limits.maxPoints)
  );

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const { job, error: jobError, elapsedMs, isRunning, start, cancel, reset } = useVideoJob();

  useEffect(() => {
    getDemoClips()
      .then(setDemoClips)
      .catch(() => {});
  }, []);

  const handleLoadDemoClip = async (clipId: string) => {
    try {
      const data = await getDemoClipResult(clipId);
      if (videoUrl && videoUrl.startsWith("blob:")) {
        URL.revokeObjectURL(videoUrl);
      }
      setUploadError(null);
      setVideoFile(null);
      setVideoUrl(`/demo_clips/${encodeURIComponent(clipId)}.mp4`);
      setDemoZones(data.zones);
      setDemoResult(data.result);
      setCurrentTime(0);
      setSnapshotUrl(null);
      reset();
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : "Failed to load demo clip");
    }
  };

  useEffect(() => {
    return () => {
      if (videoUrl) {
        URL.revokeObjectURL(videoUrl);
      }
    };
  }, [videoUrl]);

  const handleSelectFile = (file: File) => {
    const err = validateVideoFile(file, {
      allowed_types: videoCfg.allowed_types,
      max_upload_mb: videoCfg.max_upload_mb,
    });
    if (err) {
      setUploadError(err);
      return;
    }
    if (videoUrl) {
      URL.revokeObjectURL(videoUrl);
    }
    setUploadError(null);
    setVideoFile(file);
    setDemoResult(null);
    setDemoZones([]);
    setVideoUrl(URL.createObjectURL(file));
    setVideoDuration(0);
    setCurrentTime(0);
    setSnapshotUrl(null);
    reset();
  };

  const handleDurationLoaded = (duration: number) => {
    setVideoDuration(duration);
    const err = validateVideoDuration(duration, videoCfg.max_duration_s);
    if (err) {
      setUploadError(err);
    }
  };

  const handleAnalyse = async () => {
    if (!videoFile || uploadError) {
      return;
    }
    try {
      await start(videoFile, zoneState.zones, conf, sampleFps, logIncidents);
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : "Failed to start video job");
    }
  };

  const handleClear = () => {
    if (videoUrl) {
      URL.revokeObjectURL(videoUrl);
    }
    setVideoFile(null);
    setDemoResult(null);
    setDemoZones([]);
    setVideoUrl(null);
    setUploadError(null);
    setVideoDuration(0);
    setSnapshotUrl(null);
    reset();
  };

  const handleSeek = (t: number) => {
    setSeekTarget((prev) => ({ t, seq: (prev?.seq ?? 0) + 1 }));
  };

  const handleExportJson = () => {
    if (!job?.result) {
      return;
    }
    const blob = new Blob([JSON.stringify(job.result, null, 2)], {
      type: "application/json",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "video-safety-result.json";
    a.click();
    URL.revokeObjectURL(url);
  };

  const fpsOptions: number[] = [];
  for (
    let f = videoCfg.sample_fps_range.min;
    f <= videoCfg.sample_fps_range.max + 1e-6;
    f += videoCfg.sample_fps_range.step
  ) {
    fpsOptions.push(Number(f.toFixed(1)));
  }

  const progressPct =
    job && job.progress.total_frames > 0
      ? Math.round((job.progress.processed_frames / job.progress.total_frames) * 100)
      : 0;

  const activeResult = demoResult ?? job?.result ?? null;
  const activeZones = demoZones.length > 0 ? demoZones : zoneState.zones;

  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
      <div className="space-y-3 lg:col-span-7">
        {demoClips.length > 0 && (
          <Panel>
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className="inline-flex items-center gap-1 font-semibold text-accent">
                <Film className="h-3.5 w-3.5" />
                <span>Sample Site Feeds:</span>
              </span>
              {demoClips.map((clip) => (
                <Button
                  key={clip.id}
                  variant="secondary"
                  size="sm"
                  onClick={() => void handleLoadDemoClip(clip.id)}
                >
                  {clip.title} ({clip.unique_persons}p, {clip.violation_episodes}ep)
                </Button>
              ))}
            </div>
          </Panel>
        )}
        <Panel>
          <PanelHeader title="Video Controls" />
          <div className="mt-2 flex flex-wrap items-center gap-3">
            <input
              ref={fileInputRef}
              type="file"
              accept={videoCfg.allowed_types.join(",")}
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) {
                  handleSelectFile(file);
                }
                e.target.value = "";
              }}
            />
            <Button
              variant="secondary"
              size="sm"
              onClick={() => fileInputRef.current?.click()}
            >
              <Upload className="h-3.5 w-3.5" />
              <span>Upload video</span>
            </Button>

            <div className="w-40">
              <div className="mb-1 flex justify-between text-[11px] text-text-secondary">
                <span>Confidence</span>
                <span className="font-mono">{conf.toFixed(2)}</span>
              </div>
              <Slider
                value={conf}
                min={config.vision.conf_range.min}
                max={config.vision.conf_range.max}
                step={config.vision.conf_range.step}
                onChange={(e) => setConf(Number(e.target.value))}
              />
            </div>

            <label className="flex items-center gap-1.5 text-xs text-text-secondary">
              <span>Sample FPS</span>
              <select
                value={sampleFps}
                onChange={(e) => setSampleFps(Number(e.target.value))}
                className="rounded-control border border-border-subtle bg-surface-2 px-1.5 py-1 font-mono text-xs text-text-primary"
              >
                {fpsOptions.map((f) => (
                  <option key={f} value={f}>
                    {f}
                  </option>
                ))}
              </select>
            </label>

            <Toggle
              pressed={logIncidents}
              onToggle={() => setLogIncidents((prev) => !prev)}
            >
              Log violations
            </Toggle>

            {!isRunning ? (
              <Button
                variant="primary"
                size="sm"
                disabled={!videoFile || Boolean(uploadError)}
                onClick={() => void handleAnalyse()}
              >
                <Play className="h-3.5 w-3.5" />
                <span>Analyse</span>
              </Button>
            ) : (
              <Button variant="danger" size="sm" onClick={() => void cancel()}>
                <X className="h-3.5 w-3.5" />
                <span>Cancel</span>
              </Button>
            )}

            {videoFile && (
              <Button variant="ghost" size="sm" onClick={handleClear}>
                <Trash2 className="h-3.5 w-3.5" />
                <span>Clear</span>
              </Button>
            )}
          </div>

          {isRunning && job && (
            <div className="mt-3 space-y-1">
              <div className="flex items-center justify-between text-xs text-text-secondary">
                <span className="inline-flex items-center gap-1.5">
                  <Loader2 className="h-3.5 w-3.5 animate-spin text-accent" />
                  <span>
                    {job.state === "queued"
                      ? "Queued..."
                      : `Processing ${job.progress.processed_frames} / ${job.progress.total_frames} frames`}
                  </span>
                </span>
                <span className="font-mono">{(elapsedMs / 1000).toFixed(1)}s</span>
              </div>
              <div className="h-2 overflow-hidden rounded bg-surface-2">
                <div
                  style={{ width: `${progressPct}%` }}
                  className="h-full bg-accent transition-all"
                />
              </div>
            </div>
          )}

          {uploadError && (
            <div className="mt-2 rounded-control border border-red-500/40 bg-red-950/40 px-3 py-2 text-xs text-red-200">
              {uploadError}
            </div>
          )}
        </Panel>

        <div className="flex flex-wrap items-center gap-3 px-1">
          <Toggle
            pressed={layers.persons}
            onToggle={() => onToggleLayer("persons")}
          >
            Persons
          </Toggle>
          <Toggle
            pressed={layers.ppe}
            onToggle={() => onToggleLayer("ppe")}
          >
            PPE
          </Toggle>
          <Toggle
            pressed={layers.violations}
            onToggle={() => onToggleLayer("violations")}
          >
            Violations
          </Toggle>
          <Toggle
            pressed={layers.zones}
            onToggle={() => onToggleLayer("zones")}
          >
            Zones
          </Toggle>
        </div>

        {!videoUrl ? (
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
              if (file) {
                handleSelectFile(file);
              }
            }}
            onClick={() => fileInputRef.current?.click()}
            className={`flex h-72 cursor-pointer flex-col items-center justify-center rounded-panel border-2 border-dashed p-6 text-center transition-colors ${
              dragOver
                ? "border-accent bg-accent/10"
                : "border-border-subtle bg-surface-1 hover:border-accent/60"
            }`}
          >
            <Upload className="mb-2 h-8 w-8 text-accent" />
            <div className="text-sm font-medium text-text-primary">
              Drop a short site video here or click to upload
            </div>
            <div className="mt-1 text-xs text-text-muted">
              MP4, WebM, MOV · Max {videoCfg.max_upload_mb} MB · Max {videoCfg.max_duration_s}s
            </div>
          </div>
        ) : snapshotUrl && snapshotEl ? (
          <Panel>
            <PanelHeader
              title="Draw Danger Zones on Frame"
              actions={
                <Button
                  variant="primary"
                  size="sm"
                  onClick={() => {
                    setSnapshotUrl(null);
                    setSnapshotEl(null);
                  }}
                >
                  Done drawing
                </Button>
              }
            />
            <div className="mt-2">
              <ZoneCanvas
                imageUrl={snapshotUrl}
                imageElement={snapshotEl}
                mode="draw"
                zones={zoneState.zones}
                draftPoints={zoneState.draftPoints}
                scanResult={null}
                layers={layers}
                highlightedPersonId={null}
                onAddVertex={(pt: [number, number]) =>
                  dispatchZone({ type: "add_vertex", point: pt })
                }
                onCloseZone={() => dispatchZone({ type: "close_zone" })}
              />
            </div>
          </Panel>
        ) : (
          <VideoPlayer
            videoUrl={videoUrl}
            zones={activeZones}
            result={activeResult}
            layers={layers}
            sampleFps={sampleFps}
            seekTarget={seekTarget}
            onTimeUpdate={setCurrentTime}
            onDurationLoaded={handleDurationLoaded}
            onCodecError={setUploadError}
            onDrawZonesOnFrame={(url) => {
              const img = new Image();
              img.onload = () => {
                setSnapshotEl(img);
                setSnapshotUrl(url);
              };
              img.src = url;
            }}
          />
        )}

        {activeResult && (
          <VideoTimeline
            events={activeResult.events}
            duration={activeResult.video.duration_s || videoDuration}
            currentTime={currentTime}
            onSeek={handleSeek}
          />
        )}
      </div>

      <div className="lg:col-span-5">
        <VideoResultsPanel
          result={activeResult}
          error={jobError}
          onSeek={handleSeek}
          onExportJson={handleExportJson}
        />
      </div>
    </div>
  );
}
