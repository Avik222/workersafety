export interface ImageRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export function computeContainedRect(
  containerWidth: number,
  containerHeight: number,
  naturalWidth: number,
  naturalHeight: number
): ImageRect {
  if (
    containerWidth <= 0 ||
    containerHeight <= 0 ||
    naturalWidth <= 0 ||
    naturalHeight <= 0
  ) {
    return { x: 0, y: 0, width: 0, height: 0 };
  }
  const containerRatio = containerWidth / containerHeight;
  const imageRatio = naturalWidth / naturalHeight;
  if (imageRatio > containerRatio) {
    const width = containerWidth;
    const height = width / imageRatio;
    return { x: 0, y: (containerHeight - height) / 2, width, height };
  }
  const height = containerHeight;
  const width = height * imageRatio;
  return { x: (containerWidth - width) / 2, y: 0, width, height };
}

export function clampUnit(val: number): number {
  return Math.max(0, Math.min(1, val));
}

export function toNormalized(
  canvasX: number,
  canvasY: number,
  rect: ImageRect
): [number, number] {
  if (rect.width <= 0 || rect.height <= 0) return [0, 0];
  return [
    clampUnit((canvasX - rect.x) / rect.width),
    clampUnit((canvasY - rect.y) / rect.height),
  ];
}

export function toCanvas(
  normX: number,
  normY: number,
  rect: ImageRect
): [number, number] {
  return [rect.x + normX * rect.width, rect.y + normY * rect.height];
}

export function validatePolygon(
  points: ReadonlyArray<readonly [number, number]>
): { valid: boolean; reason: string | null } {
  if (points.length < 3) {
    return { valid: false, reason: "At least 3 points are required" };
  }
  const eps = 1e-4;
  for (let i = 0; i < points.length; i++) {
    const curr = points[i];
    const next = points[(i + 1) % points.length];
    if (Math.hypot(curr[0] - next[0], curr[1] - next[1]) < eps) {
      return { valid: false, reason: "Polygon has consecutive duplicate vertices" };
    }
  }
  return { valid: true, reason: null };
}

export function polygonCentroid(
  points: ReadonlyArray<readonly [number, number]>
): [number, number] {
  if (points.length === 0) return [0, 0];
  let sumX = 0;
  let sumY = 0;
  for (const [x, y] of points) {
    sumX += x;
    sumY += y;
  }
  return [sumX / points.length, sumY / points.length];
}

export function pointInPolygon(
  px: number,
  py: number,
  points: ReadonlyArray<readonly [number, number]>
): boolean {
  const n = points.length;
  if (n < 3) return false;
  let inside = false;
  for (let i = 0, j = n - 1; i < n; j = i++) {
    const [xi, yi] = points[i];
    const [xj, yj] = points[j];
    const intersect =
      yi > py !== yj > py &&
      px < ((xj - xi) * (py - yi)) / (yj - yi || 1e-12) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

export function bboxToCanvas(
  bbox: readonly [number, number, number, number],
  rect: ImageRect
): ImageRect {
  const [x1, y1, x2, y2] = bbox;
  return {
    x: rect.x + x1 * rect.width,
    y: rect.y + y1 * rect.height,
    width: Math.max(1, (x2 - x1) * rect.width),
    height: Math.max(1, (y2 - y1) * rect.height),
  };
}

export function pointInBbox(
  px: number,
  py: number,
  bbox: readonly [number, number, number, number]
): boolean {
  return px >= bbox[0] && px <= bbox[2] && py >= bbox[1] && py <= bbox[3];
}
