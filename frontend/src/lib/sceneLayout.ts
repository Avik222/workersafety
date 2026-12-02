import type { SiteBounds } from "../api/types";

export interface FittedZoomResult {
  zoom: number;
  minZoom: number;
  maxZoom: number;
}

export type LabelDensityOverride = "auto" | "full" | "compact" | "off";
export type LabelDensity = "full" | "compact" | "minimal" | "off";

export interface ScreenTag {
  id: string;
  x: number;
  y: number;
  width: number;
  height: number;
}

export function siteExtentFromBounds(bounds: SiteBounds, extraHeight = 16): number {
  const width = Math.max(1, bounds.x_max - bounds.x_min);
  const depth = Math.max(1, bounds.z_max - bounds.z_min);
  return Math.max(width, depth) + extraHeight * 0.4;
}

export function fitOrthographicZoom(
  canvasWidth: number,
  canvasHeight: number,
  siteExtent: number,
  margin = 0.14
): FittedZoomResult {
  if (canvasWidth <= 16 || canvasHeight <= 16 || siteExtent <= 0) {
    return { zoom: 10, minZoom: 5, maxZoom: 30 };
  }
  const safeMargin = Math.max(0, Math.min(0.45, margin));
  const isoSpanX = siteExtent * Math.SQRT2;
  const isoSpanY = siteExtent * 0.96;
  const zoomX = canvasWidth / (isoSpanX * (1 + safeMargin));
  const zoomY = canvasHeight / (isoSpanY * (1 + safeMargin));
  const zoom = Math.max(2, Math.min(48, Number(Math.min(zoomX, zoomY).toFixed(2))));
  return {
    zoom,
    minZoom: Number(Math.max(1.5, zoom * 0.55).toFixed(2)),
    maxZoom: Number(Math.min(64, zoom * 2.8).toFixed(2)),
  };
}

export function chooseLabelDensity(
  canvasWidth: number,
  override: LabelDensityOverride
): LabelDensity {
  if (override !== "auto") return override;
  if (canvasWidth >= 720) return "full";
  if (canvasWidth >= 440) return "compact";
  return "minimal";
}

export function clampAndDeoverlapTags<T extends ScreenTag>(
  tags: T[],
  canvasWidth: number,
  canvasHeight: number,
  inset = 12
): T[] {
  if (canvasWidth <= 0 || canvasHeight <= 0 || tags.length === 0) {
    return tags;
  }

  const placed: T[] = [];
  for (const tag of tags) {
    const halfW = tag.width / 2;
    const halfH = tag.height / 2;
    const minX = Math.min(canvasWidth / 2, inset + halfW);
    const maxX = Math.max(minX, canvasWidth - inset - halfW);
    const minY = Math.min(canvasHeight / 2, inset + halfH);
    const maxY = Math.max(minY, canvasHeight - inset - halfH);

    const x = Math.max(minX, Math.min(maxX, tag.x));
    let y = Math.max(minY, Math.min(maxY, tag.y));

    for (let attempt = 0; attempt < 8; attempt++) {
      const collides = placed.some(
        (other) =>
          Math.abs(x - other.x) < (tag.width + other.width) / 2 + 4 &&
          Math.abs(y - other.y) < (tag.height + other.height) / 2 + 4
      );
      if (!collides) break;
      const step = (attempt % 2 === 0 ? -1 : 1) * (Math.floor(attempt / 2) + 1) * (tag.height + 6);
      const candidateY = Math.max(minY, Math.min(maxY, y + step));
      if (Math.abs(candidateY - y) > 1) {
        y = candidateY;
      } else {
        y = Math.max(minY, Math.min(maxY, y - (tag.height + 6)));
      }
    }

    placed.push({ ...tag, x, y });
  }
  return placed;
}
