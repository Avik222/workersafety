import { useCallback, useEffect, useRef, useState } from "react";

import type { DrawnZone, ScanResult, ScannedPerson } from "../api/types";
import { LEVEL_STYLES } from "../lib/levels";
import {
  computeContainedRect,
  pointInBbox,
  toCanvas,
  toNormalized,
  type ImageRect,
} from "./geometry";
import { drawZonesAndOverlays, type OverlayLayers } from "./overlays";

interface ZoneCanvasProps {
  imageUrl: string;
  imageElement: HTMLImageElement | null;
  mode: "draw" | "view";
  zones: DrawnZone[];
  draftPoints: Array<[number, number]>;
  scanResult: ScanResult | null;
  layers: OverlayLayers;
  highlightedPersonId: number | null;
  onAddVertex: (point: [number, number]) => void;
  onCloseZone: () => void;
  onHoverPersonChange?: (personId: number | null) => void;
}

export function ZoneCanvas({
  imageUrl,
  imageElement,
  mode,
  zones,
  draftPoints,
  scanResult,
  layers,
  highlightedPersonId,
  onAddVertex,
  onCloseZone,
  onHoverPersonChange,
}: ZoneCanvasProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [containerSize, setContainerSize] = useState({ width: 0, height: 0 });
  const [cursorNorm, setCursorNorm] = useState<[number, number] | null>(null);
  const [hoveredPerson, setHoveredPerson] = useState<{
    person: ScannedPerson;
    x: number;
    y: number;
  } | null>(null);

  useEffect(() => {
    const el = containerRef.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver((entries) => {
      for (const entry of entries) {
        setContainerSize({
          width: entry.contentRect.width,
          height: entry.contentRect.height,
        });
      }
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const getImageRect = useCallback((): ImageRect => {
    const natW = imageElement?.naturalWidth ?? 0;
    const natH = imageElement?.naturalHeight ?? 0;
    return computeContainedRect(
      containerSize.width,
      containerSize.height,
      natW,
      natH
    );
  }, [containerSize, imageElement]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const dpr = window.devicePixelRatio || 1;
    const w = Math.max(1, Math.floor(containerSize.width));
    const h = Math.max(1, Math.floor(containerSize.height));
    canvas.width = Math.floor(w * dpr);
    canvas.height = Math.floor(h * dpr);
    canvas.style.width = `${w}px`;
    canvas.style.height = `${h}px`;

    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);

    const rect = getImageRect();
    if (rect.width <= 0 || rect.height <= 0) return;

    drawZonesAndOverlays(
      ctx,
      rect,
      zones,
      mode === "draw" ? draftPoints : [],
      mode === "draw" ? cursorNorm : null,
      scanResult,
      layers,
      highlightedPersonId
    );
  }, [
    containerSize,
    getImageRect,
    zones,
    draftPoints,
    cursorNorm,
    mode,
    scanResult,
    layers,
    highlightedPersonId,
  ]);

  const getLocalPos = (
    event: React.MouseEvent<HTMLCanvasElement>
  ): [number, number] | null => {
    const canvas = canvasRef.current;
    if (!canvas) return null;
    const bounds = canvas.getBoundingClientRect();
    return [event.clientX - bounds.left, event.clientY - bounds.top];
  };

  const handleMouseMove = (event: React.MouseEvent<HTMLCanvasElement>) => {
    const pos = getLocalPos(event);
    if (!pos) return;
    const rect = getImageRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    const norm = toNormalized(pos[0], pos[1], rect);
    setCursorNorm(norm);

    if (scanResult && layers.persons) {
      const hit = scanResult.persons.find((p) =>
        pointInBbox(norm[0], norm[1], p.bbox)
      );
      if (hit) {
        setHoveredPerson({ person: hit, x: pos[0], y: pos[1] });
        onHoverPersonChange?.(hit.id);
        return;
      }
    }
    setHoveredPerson(null);
    onHoverPersonChange?.(null);
  };

  const handleClick = (event: React.MouseEvent<HTMLCanvasElement>) => {
    if (mode !== "draw") return;
    const pos = getLocalPos(event);
    if (!pos) return;
    const rect = getImageRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    if (
      pos[0] < rect.x ||
      pos[0] > rect.x + rect.width ||
      pos[1] < rect.y ||
      pos[1] > rect.y + rect.height
    ) {
      return;
    }

    if (draftPoints.length >= 3) {
      const [firstX, firstY] = toCanvas(
        draftPoints[0][0],
        draftPoints[0][1],
        rect
      );
      if (Math.hypot(pos[0] - firstX, pos[1] - firstY) <= 12) {
        onCloseZone();
        return;
      }
    }

    onAddVertex(toNormalized(pos[0], pos[1], rect));
  };

  const handleDoubleClick = () => {
    if (mode === "draw" && draftPoints.length >= 3) {
      onCloseZone();
    }
  };

  return (
    <div
      ref={containerRef}
      className="relative h-[46dvh] sm:h-[52dvh] lg:h-[calc(100dvh-310px)] min-h-[280px] max-h-[620px] w-full overflow-hidden rounded-panel border border-border-subtle bg-surface-0 select-none"
    >
      <img
        src={imageUrl}
        alt="Uploaded construction site"
        className="h-full w-full object-contain pointer-events-none"
      />
      <canvas
        ref={canvasRef}
        onMouseMove={handleMouseMove}
        onMouseLeave={() => {
          setCursorNorm(null);
          setHoveredPerson(null);
          onHoverPersonChange?.(null);
        }}
        onClick={handleClick}
        onDoubleClick={handleDoubleClick}
        className={`absolute inset-0 ${
          mode === "draw" ? "cursor-crosshair" : "cursor-default"
        }`}
      />

      {hoveredPerson && (
        <div
          style={{
            left: Math.min(hoveredPerson.x + 12, Math.max(12, containerSize.width - 210)),
            top: Math.max(8, hoveredPerson.y - 12),
          }}
          className="pointer-events-none absolute z-10 w-48 rounded-lg border border-slate-700 bg-slate-950/95 p-2 text-[11px] font-mono shadow-xl"
        >
          <div className="flex items-center justify-between">
            <span className="font-semibold text-white">
              Person {hoveredPerson.person.id + 1}
            </span>
            <span className={LEVEL_STYLES[hoveredPerson.person.risk.level].textClass}>
              {hoveredPerson.person.risk.score} ({hoveredPerson.person.risk.level})
            </span>
          </div>
          <div className="mt-1 text-slate-300">
            Helmet: {hoveredPerson.person.helmet}
          </div>
          <div className="text-slate-300">
            Vest: {hoveredPerson.person.vest}
          </div>
          <div className="text-slate-400">
            Zones:{" "}
            {hoveredPerson.person.zone_ids.length > 0
              ? hoveredPerson.person.zone_ids.join(", ")
              : "none"}
          </div>
        </div>
      )}
    </div>
  );
}
