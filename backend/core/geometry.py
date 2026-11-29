import math
from collections.abc import Sequence

from backend.core.models import Position


def point_in_circle(
    px: float, pz: float, cx: float, cz: float, radius: float
) -> bool:
    dx = px - cx
    dz = pz - cz
    return dx * dx + dz * dz <= radius * radius


def _point_on_segment(
    px: float,
    py: float,
    ax: float,
    ay: float,
    bx: float,
    by: float,
    eps: float = 1e-9,
) -> bool:
    cross = (px - ax) * (by - ay) - (py - ay) * (bx - ax)
    if abs(cross) > eps:
        return False
    dot = (px - ax) * (bx - ax) + (py - ay) * (by - ay)
    if dot < -eps:
        return False
    sq_len = (bx - ax) ** 2 + (by - ay) ** 2
    return dot <= sq_len + eps


def point_in_polygon(
    px: float,
    py: float,
    polygon: Sequence[Sequence[float]],
) -> bool:
    n = len(polygon)
    if n < 3:
        return False
    inside = False
    for i in range(n):
        ax, ay = polygon[i][0], polygon[i][1]
        bx, by = polygon[(i + 1) % n][0], polygon[(i + 1) % n][1]
        if _point_on_segment(px, py, ax, ay, bx, by):
            return True
        if (ay > py) != (by > py):
            x_intersect = ax + (py - ay) * (bx - ax) / (by - ay)
            if px < x_intersect:
                inside = not inside
    return inside


def clamp_to_bounds(position: Position, bounds: dict[str, float]) -> Position:
    x = min(max(position.x, float(bounds["x_min"])), float(bounds["x_max"]))
    z = min(max(position.z, float(bounds["z_min"])), float(bounds["z_max"]))
    return Position(x=x, z=z)


def move_towards(
    position: Position,
    target: Position,
    max_step: float,
    arrive_tolerance: float = 0.0,
) -> tuple[Position, bool]:
    dx = target.x - position.x
    dz = target.z - position.z
    dist = math.hypot(dx, dz)
    if dist <= max_step or dist - max_step <= arrive_tolerance:
        return Position(x=target.x, z=target.z), True
    ratio = max_step / dist
    return Position(x=position.x + dx * ratio, z=position.z + dz * ratio), False
