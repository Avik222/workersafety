import type { Position, SiteBounds } from "../api/types";

export function dampNumber(
  current: number,
  target: number,
  lambda: number,
  dt: number
): number {
  if (dt <= 0) return current;
  const factor = 1 - Math.exp(-lambda * dt);
  return current + (target - current) * factor;
}

export function dampPosition(
  current: Position,
  target: Position,
  lambda: number,
  dt: number
): Position {
  return {
    x: dampNumber(current.x, target.x, lambda, dt),
    z: dampNumber(current.z, target.z, lambda, dt),
  };
}

export function clampToSiteBounds(
  x: number,
  z: number,
  bounds: SiteBounds
): Position {
  return {
    x: Math.min(Math.max(x, bounds.x_min), bounds.x_max),
    z: Math.min(Math.max(z, bounds.z_min), bounds.z_max),
  };
}
