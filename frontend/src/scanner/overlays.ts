import { ApiError } from "../api/client";
import type { DrawnZone, ScanDetection, ScanResult } from "../api/types";
import { LEVEL_STYLES } from "../lib/levels";
import { bboxToCanvas, polygonCentroid, toCanvas, type ImageRect } from "./geometry";

export interface OverlayLayers {
  persons: boolean;
  ppe: boolean;
  violations: boolean;
  zones: boolean;
}

export interface OverlayBoxInstruction {
  id: number;
  kind: "person" | "ppe" | "other";
  label: string;
  color: string;
  x: number;
  y: number;
  width: number;
  height: number;
  highlighted: boolean;
  halo: boolean;
  dashed: boolean;
}

function ppeColor(det: ScanDetection): string {
  if (det.role === "helmet" || det.role === "vest") return "#22c55e";
  if (det.role === "no_helmet" || det.role === "no_vest") return "#ef4444";
  return "#94a3b8";
}

export function buildOverlayInstructions(
  result: ScanResult,
  rect: ImageRect,
  layers: OverlayLayers,
  highlightedPersonId: number | null
): OverlayBoxInstruction[] {
  const instructions: OverlayBoxInstruction[] = [];

  if (layers.persons) {
    for (const person of result.persons) {
      const box = bboxToCanvas(person.bbox, rect);
      const color = LEVEL_STYLES[person.risk.level].hex;
      const inZone = person.zone_ids.length > 0;
      const showHalo = layers.violations && inZone;
      const isHeuristicOrInferred =
        person.helmet_evidence === "inferred_absence" ||
        person.vest_evidence === "color_heuristic" ||
        person.vest_evidence === "inferred_absence";
      instructions.push({
        id: person.id,
        kind: "person",
        label: `Person ${person.id + 1} (${person.risk.score} ${person.risk.level})`,
        color,
        x: box.x,
        y: box.y,
        width: box.width,
        height: box.height,
        highlighted: highlightedPersonId === person.id,
        halo: showHalo,
        dashed: isHeuristicOrInferred,
      });
    }
  }

  if (layers.ppe) {
    for (const det of result.detections) {
      if (det.role === "person") continue;
      const isViolation = det.role === "no_helmet" || det.role === "no_vest";
      if (isViolation && !layers.violations && !layers.ppe) continue;
      const box = bboxToCanvas(det.bbox, rect);
      instructions.push({
        id: det.id + 10000,
        kind: det.role === "other" ? "other" : "ppe",
        label: `${det.role} ${(det.confidence * 100).toFixed(0)}%`,
        color: ppeColor(det),
        x: box.x,
        y: box.y,
        width: box.width,
        height: box.height,
        highlighted: false,
        halo: false,
        dashed: false,
      });
    }
  } else if (layers.violations) {
    for (const det of result.detections) {
      if (det.role !== "no_helmet" && det.role !== "no_vest") continue;
      const box = bboxToCanvas(det.bbox, rect);
      instructions.push({
        id: det.id + 10000,
        kind: "ppe",
        label: `${det.role} ${(det.confidence * 100).toFixed(0)}%`,
        color: "#ef4444",
        x: box.x,
        y: box.y,
        width: box.width,
        height: box.height,
        highlighted: false,
        halo: false,
        dashed: false,
      });
    }
  }

  return instructions;
}

export function drawZonesAndOverlays(
  ctx: CanvasRenderingContext2D,
  rect: ImageRect,
  zones: DrawnZone[],
  draftPoints: Array<[number, number]>,
  cursorNorm: [number, number] | null,
  result: ScanResult | null,
  layers: OverlayLayers,
  highlightedPersonId: number | null
): void {
  if (layers.zones) {
    for (const zone of zones) {
      if (zone.points.length < 3) continue;
      ctx.save();
      ctx.beginPath();
      zone.points.forEach(([nx, ny], idx) => {
        const [cx, cy] = toCanvas(nx, ny, rect);
        if (idx === 0) ctx.moveTo(cx, cy);
        else ctx.lineTo(cx, cy);
      });
      ctx.closePath();
      ctx.fillStyle = "rgba(239, 68, 68, 0.22)";
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.strokeStyle = "#ef4444";
      ctx.stroke();

      const [cnX, cnY] = polygonCentroid(zone.points);
      const [labelX, labelY] = toCanvas(cnX, cnY, rect);
      ctx.font = "600 12px monospace";
      const textWidth = ctx.measureText(zone.name).width;
      ctx.fillStyle = "rgba(15, 23, 42, 0.85)";
      ctx.fillRect(labelX - textWidth / 2 - 6, labelY - 10, textWidth + 12, 20);
      ctx.strokeStyle = "#ef4444";
      ctx.lineWidth = 1;
      ctx.strokeRect(labelX - textWidth / 2 - 6, labelY - 10, textWidth + 12, 20);
      ctx.fillStyle = "#fecaca";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(zone.name, labelX, labelY);
      ctx.restore();
    }
  }

  if (draftPoints.length > 0) {
    ctx.save();
    ctx.beginPath();
    draftPoints.forEach(([nx, ny], idx) => {
      const [cx, cy] = toCanvas(nx, ny, rect);
      if (idx === 0) ctx.moveTo(cx, cy);
      else ctx.lineTo(cx, cy);
    });
    if (cursorNorm) {
      const [curX, curY] = toCanvas(cursorNorm[0], cursorNorm[1], rect);
      ctx.lineTo(curX, curY);
    }
    ctx.lineWidth = 2;
    ctx.setLineDash([6, 4]);
    ctx.strokeStyle = "#f87171";
    ctx.stroke();
    ctx.setLineDash([]);

    draftPoints.forEach(([nx, ny], idx) => {
      const [cx, cy] = toCanvas(nx, ny, rect);
      ctx.beginPath();
      ctx.arc(cx, cy, idx === 0 ? 6 : 4, 0, Math.PI * 2);
      ctx.fillStyle = idx === 0 ? "#22d3ee" : "#ef4444";
      ctx.fill();
      ctx.lineWidth = 1.5;
      ctx.strokeStyle = "#ffffff";
      ctx.stroke();
    });
    ctx.restore();
  }

  if (result) {
    const boxes = buildOverlayInstructions(
      result,
      rect,
      layers,
      highlightedPersonId
    );
    for (const box of boxes) {
      ctx.save();
      if (box.halo) {
        ctx.strokeStyle = "rgba(239, 68, 68, 0.45)";
        ctx.lineWidth = 8;
        ctx.strokeRect(box.x - 2, box.y - 2, box.width + 4, box.height + 4);
      }
      ctx.strokeStyle = box.color;
      ctx.lineWidth = box.highlighted ? 4 : 2;
      ctx.setLineDash(box.dashed ? [6, 4] : []);
      ctx.strokeRect(box.x, box.y, box.width, box.height);
      ctx.setLineDash([]);

      ctx.font = "600 11px monospace";
      const textWidth = ctx.measureText(box.label).width;
      const tagY = box.y >= 18 ? box.y - 18 : box.y;
      ctx.fillStyle = "rgba(15, 23, 42, 0.88)";
      ctx.fillRect(box.x, tagY, textWidth + 10, 17);
      ctx.fillStyle = box.color;
      ctx.textBaseline = "middle";
      ctx.fillText(box.label, box.x + 5, tagY + 8.5);
      ctx.restore();
    }
  }
}

export function renderAnnotatedExport(
  img: HTMLImageElement,
  zones: DrawnZone[],
  result: ScanResult | null,
  layers: OverlayLayers
): HTMLCanvasElement {
  const width = img.naturalWidth || img.width;
  const height = img.naturalHeight || img.height;
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (ctx) {
    ctx.drawImage(img, 0, 0, width, height);
    drawZonesAndOverlays(
      ctx,
      { x: 0, y: 0, width, height },
      zones,
      [],
      null,
      result,
      layers,
      null
    );
  }
  return canvas;
}

export function formatScanError(err: unknown): string {
  if (err instanceof ApiError) {
    if (err.status === 415) return `Unsupported or invalid image (415): ${err.message}`;
    if (err.status === 413) return `Image too large (413): ${err.message}`;
    if (err.status === 422) return `Invalid scan parameters (422): ${err.message}`;
    if (err.status === 503) return `Model unavailable (503): ${err.message}`;
    return `${err.code}: ${err.message}`;
  }
  if (err instanceof Error) return err.message;
  return "Scan failed";
}
