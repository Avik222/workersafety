import {
  Download,
  Pause,
  Pencil,
  Play,
  SkipBack,
  SkipForward,
} from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";

import type { DrawnZone, RiskLevel, VideoResult } from "../api/types";
import { Button } from "../ui";
import type { OverlayLayers } from "./overlays";
import {
  buildVideoFrameOverlayInstructions,
  findNearestSampledFrame,
  formatVideoTime,
} from "./videoUtils";

interface VideoPlayerProps {
  videoUrl: string;
  zones: DrawnZone[];
  result: VideoResult | null;
  layers: OverlayLayers;
  sampleFps: number;
  seekTarget: { t: number; seq: number } | null;
  onTimeUpdate: (t: number) => void;
  onDurationLoaded: (duration: number) => void;
  onCodecError: (message: string) => void;
  onDrawZonesOnFrame: (snapshotUrl: string, width: number, height: number) => void;
}

const LEVEL_COLORS: Record<RiskLevel, string> = {
  LOW: "#22c55e",
  MODERATE: "#f59e0b",
  HIGH: "#f97316",
  CRITICAL: "#ef4444",
};

const SPEED_OPTIONS = [0.5, 1, 1.5, 2];

function drawOverlayToContext(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  t: number,
  zones: DrawnZone[],
  result: VideoResult | null,
  layers: OverlayLayers
) {
  if (layers.zones && zones.length > 0) {
    ctx.save();
    for (const zone of zones) {
      if (zone.points.length < 3) {
        continue;
      }
      ctx.beginPath();
      zone.points.forEach(([nx, ny], idx) => {
        const px = nx * width;
        const py = ny * height;
        if (idx === 0) {
          ctx.moveTo(px, py);
        } else {
          ctx.lineTo(px, py);
        }
      });
      ctx.closePath();
      ctx.fillStyle = "rgba(239, 68, 68, 0.16)";
      ctx.fill();
      ctx.strokeStyle = "rgba(239, 68, 68, 0.75)";
      ctx.lineWidth = 2;
      ctx.stroke();
    }
    ctx.restore();
  }

  if (!result) {
    return;
  }

  const frame = findNearestSampledFrame(result.frames, t);
  if (!frame) {
    return;
  }

  const instructions = buildVideoFrameOverlayInstructions(frame, layers, LEVEL_COLORS);
  ctx.save();
  ctx.font = "600 12px ui-monospace, SFMono-Regular, Menlo, monospace";

  for (const item of instructions) {
    const [x1, y1, x2, y2] = item.bbox;
    const rx = x1 * width;
    const ry = y1 * height;
    const rw = (x2 - x1) * width;
    const rh = (y2 - y1) * height;

    ctx.strokeStyle = item.color;
    ctx.lineWidth = item.kind === "person" ? 2.5 : 1.5;
    ctx.setLineDash(item.dashed ? [6, 4] : []);
    ctx.strokeRect(rx, ry, rw, rh);

    if (item.inZone) {
      ctx.setLineDash([]);
      ctx.strokeStyle = "rgba(239, 68, 68, 0.65)";
      ctx.lineWidth = 4;
      ctx.strokeRect(rx - 3, ry - 3, rw + 6, rh + 6);
    }

    ctx.setLineDash([]);
    const padX = 4;
    const labelW = ctx.measureText(item.label).width + padX * 2;
    const labelY = Math.max(16, ry);
    ctx.fillStyle = "rgba(15, 23, 42, 0.88)";
    ctx.fillRect(rx, labelY - 16, labelW, 16);
    ctx.fillStyle = item.color;
    ctx.fillText(item.label, rx + padX, labelY - 4);
  }
  ctx.restore();
}

export function VideoPlayer({
  videoUrl,
  zones,
  result,
  layers,
  sampleFps,
  seekTarget,
  onTimeUpdate,
  onDurationLoaded,
  onCodecError,
  onDrawZonesOnFrame,
}: VideoPlayerProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);

  const [playing, setPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [speed, setSpeed] = useState(1);
  const [exporting, setExporting] = useState(false);
  const [exportProgress, setExportProgress] = useState(0);
  const [exportError, setExportError] = useState<string | null>(null);

  const renderOverlay = useCallback(
    (t: number) => {
      const canvas = canvasRef.current;
      const video = videoRef.current;
      if (!canvas || !video) {
        return;
      }
      const rect = video.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) {
        return;
      }
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const targetW = Math.round(rect.width * dpr);
      const targetH = Math.round(rect.height * dpr);
      if (canvas.width !== targetW || canvas.height !== targetH) {
        canvas.width = targetW;
        canvas.height = targetH;
      }
      const ctx = canvas.getContext("2d");
      if (!ctx) {
        return;
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, rect.width, rect.height);
      drawOverlayToContext(ctx, rect.width, rect.height, t, zones, result, layers);
    },
    [layers, result, zones]
  );

  useEffect(() => {
    const container = containerRef.current;
    if (!container) {
      return;
    }
    const observer = new ResizeObserver(() => {
      const video = videoRef.current;
      renderOverlay(video ? video.currentTime : 0);
    });
    observer.observe(container);
    return () => observer.disconnect();
  }, [renderOverlay]);

  useEffect(() => {
    const video = videoRef.current;
    if (!video) {
      return;
    }
    let rafId: number | null = null;
    let rvfcId: number | null = null;
    const videoWithRvfc = video as HTMLVideoElement & {
      requestVideoFrameCallback?: (cb: () => void) => number;
      cancelVideoFrameCallback?: (id: number) => void;
    };

    const tick = () => {
      const t = video.currentTime;
      setCurrentTime(t);
      onTimeUpdate(t);
      renderOverlay(t);
      if (!video.paused && !video.ended) {
        if (videoWithRvfc.requestVideoFrameCallback) {
          rvfcId = videoWithRvfc.requestVideoFrameCallback(tick);
        } else {
          rafId = window.requestAnimationFrame(tick);
        }
      }
    };

    renderOverlay(video.currentTime);
    if (playing) {
      if (videoWithRvfc.requestVideoFrameCallback) {
        rvfcId = videoWithRvfc.requestVideoFrameCallback(tick);
      } else {
        rafId = window.requestAnimationFrame(tick);
      }
    }

    return () => {
      if (rafId !== null) {
        window.cancelAnimationFrame(rafId);
      }
      if (rvfcId !== null && videoWithRvfc.cancelVideoFrameCallback) {
        videoWithRvfc.cancelVideoFrameCallback(rvfcId);
      }
    };
  }, [onTimeUpdate, playing, renderOverlay]);

  useEffect(() => {
    if (!seekTarget || !videoRef.current) {
      return;
    }
    videoRef.current.currentTime = seekTarget.t;
    setCurrentTime(seekTarget.t);
    onTimeUpdate(seekTarget.t);
    renderOverlay(seekTarget.t);
  }, [onTimeUpdate, renderOverlay, seekTarget]);

  const togglePlay = () => {
    const video = videoRef.current;
    if (!video) {
      return;
    }
    if (video.paused || video.ended) {
      void video.play();
    } else {
      video.pause();
    }
  };

  const stepFrame = (dir: -1 | 1) => {
    const video = videoRef.current;
    if (!video) {
      return;
    }
    video.pause();
    const step = 1 / Math.max(0.5, sampleFps);
    const next = Math.max(0, Math.min(duration || 0, video.currentTime + dir * step));
    video.currentTime = next;
    setCurrentTime(next);
    onTimeUpdate(next);
    renderOverlay(next);
  };

  const handleSpeedChange = (nextSpeed: number) => {
    setSpeed(nextSpeed);
    if (videoRef.current) {
      videoRef.current.playbackRate = nextSpeed;
    }
  };

  const handleSnapshotForZones = () => {
    const video = videoRef.current;
    if (!video || video.videoWidth <= 0 || video.videoHeight <= 0) {
      return;
    }
    video.pause();
    const offscreen = document.createElement("canvas");
    offscreen.width = video.videoWidth;
    offscreen.height = video.videoHeight;
    const ctx = offscreen.getContext("2d");
    if (!ctx) {
      return;
    }
    ctx.drawImage(video, 0, 0, offscreen.width, offscreen.height);
    onDrawZonesOnFrame(
      offscreen.toDataURL("image/png"),
      video.videoWidth,
      video.videoHeight
    );
  };

  const handleExportVideo = async () => {
    const video = videoRef.current;
    if (!video || !result) {
      return;
    }
    setExportError(null);
    if (typeof MediaRecorder === "undefined") {
      setExportError("MediaRecorder is not supported in this browser. Use Export JSON instead.");
      return;
    }
    const mimeType = MediaRecorder.isTypeSupported("video/webm;codecs=vp9")
      ? "video/webm;codecs=vp9"
      : MediaRecorder.isTypeSupported("video/webm")
      ? "video/webm"
      : "";
    if (!mimeType) {
      setExportError("WebM recording is not supported in this browser. Use Export JSON instead.");
      return;
    }

    const offscreen = document.createElement("canvas");
    offscreen.width = video.videoWidth || 640;
    offscreen.height = video.videoHeight || 360;
    const ctx = offscreen.getContext("2d");
    if (!ctx || typeof offscreen.captureStream !== "function") {
      setExportError("Canvas captureStream is not supported in this browser.");
      return;
    }

    setExporting(true);
    setExportProgress(0);
    const stream = offscreen.captureStream(25);
    const recorder = new MediaRecorder(stream, { mimeType });
    const chunks: BlobPart[] = [];
    recorder.ondataavailable = (e) => {
      if (e.data.size > 0) {
        chunks.push(e.data);
      }
    };

    recorder.onstop = () => {
      const blob = new Blob(chunks, { type: mimeType });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = "annotated-safety-scan.webm";
      a.click();
      URL.revokeObjectURL(url);
      setExporting(false);
      setExportProgress(100);
    };

    video.pause();
    video.currentTime = 0;
    recorder.start();
    await video.play();

    const drawStep = () => {
      if (video.paused || video.ended) {
        if (recorder.state === "recording") {
          recorder.stop();
        }
        return;
      }
      ctx.drawImage(video, 0, 0, offscreen.width, offscreen.height);
      drawOverlayToContext(
        ctx,
        offscreen.width,
        offscreen.height,
        video.currentTime,
        zones,
        result,
        layers
      );
      if (duration > 0) {
        setExportProgress(Math.min(99, Math.round((video.currentTime / duration) * 100)));
      }
      window.requestAnimationFrame(drawStep);
    };
    window.requestAnimationFrame(drawStep);
  };

  return (
    <div className="space-y-2">
      <div
        ref={containerRef}
        className="relative flex max-h-[60vh] items-center justify-center overflow-hidden rounded-panel border border-border-subtle bg-black"
      >
        <video
          ref={videoRef}
          src={videoUrl}
          playsInline
          onLoadedMetadata={(e) => {
            const d = e.currentTarget.duration;
            setDuration(d);
            onDurationLoaded(d);
            renderOverlay(0);
          }}
          onPlay={() => setPlaying(true)}
          onPause={() => {
            setPlaying(false);
            if (videoRef.current) {
              renderOverlay(videoRef.current.currentTime);
            }
          }}
          onEnded={() => setPlaying(false)}
          onError={() =>
            onCodecError(
              "Browser could not decode this video file. Please convert it to H.264 MP4 and try again."
            )
          }
          className="max-h-[60vh] w-auto max-w-full object-contain"
        />
        <canvas
          ref={canvasRef}
          className="pointer-events-none absolute inset-0 m-auto h-full w-full"
        />
      </div>

      <div className="flex flex-wrap items-center gap-2 rounded-panel border border-border-subtle bg-surface-1 px-3 py-2 text-xs">
        <Button variant="secondary" size="sm" onClick={togglePlay}>
          {playing ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
          <span>{playing ? "Pause" : "Play"}</span>
        </Button>

        <Button
          variant="ghost"
          size="sm"
          aria-label="Step backward"
          onClick={() => stepFrame(-1)}
        >
          <SkipBack className="h-3.5 w-3.5" />
        </Button>
        <Button
          variant="ghost"
          size="sm"
          aria-label="Step forward"
          onClick={() => stepFrame(1)}
        >
          <SkipForward className="h-3.5 w-3.5" />
        </Button>

        <input
          type="range"
          min={0}
          max={duration || 0}
          step={0.05}
          value={currentTime}
          onChange={(e) => {
            const next = Number(e.target.value);
            if (videoRef.current) {
              videoRef.current.currentTime = next;
            }
            setCurrentTime(next);
            onTimeUpdate(next);
            renderOverlay(next);
          }}
          className="min-w-[120px] flex-1 accent-cyan-400"
        />

        <span className="font-mono text-text-secondary">
          {formatVideoTime(currentTime)} / {formatVideoTime(duration)}
        </span>

        <select
          aria-label="Playback speed"
          value={speed}
          onChange={(e) => handleSpeedChange(Number(e.target.value))}
          className="rounded-control border border-border-subtle bg-surface-2 px-1.5 py-1 font-mono text-xs text-text-primary"
        >
          {SPEED_OPTIONS.map((s) => (
            <option key={s} value={s}>
              {s}x
            </option>
          ))}
        </select>

        <Button variant="secondary" size="sm" onClick={handleSnapshotForZones}>
          <Pencil className="h-3.5 w-3.5" />
          <span>Draw zones on this frame</span>
        </Button>

        {result && (
          <Button
            variant="secondary"
            size="sm"
            disabled={exporting}
            onClick={() => void handleExportVideo()}
          >
            <Download className="h-3.5 w-3.5" />
            <span>
              {exporting ? `Recording ${exportProgress}%` : "Export annotated video (WebM)"}
            </span>
          </Button>
        )}
      </div>

      {exportError && (
        <div className="rounded-control border border-amber-500/40 bg-amber-950/40 px-3 py-2 text-xs text-amber-200">
          {exportError}
        </div>
      )}
    </div>
  );
}
