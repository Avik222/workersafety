import math

from backend.core.geometry import (
    clamp_to_bounds,
    move_towards,
    point_in_circle,
    point_in_polygon,
)
from backend.core.models import Position


def test_point_in_circle() -> None:
    assert point_in_circle(0.0, 0.0, 0.0, 0.0, 5.0) is True
    assert point_in_circle(5.0, 0.0, 0.0, 0.0, 5.0) is True
    assert point_in_circle(5.01, 0.0, 0.0, 0.0, 5.0) is False
    assert point_in_circle(3.0, 4.0, 0.0, 0.0, 5.0) is True


def test_point_in_polygon_convex_and_concave() -> None:
    concave = [
        [0.0, 0.0],
        [4.0, 0.0],
        [4.0, 4.0],
        [2.0, 1.5],
        [0.0, 4.0],
    ]
    assert point_in_polygon(1.0, 1.0, concave) is True
    assert point_in_polygon(2.0, 3.0, concave) is False
    assert point_in_polygon(2.0, 0.0, concave) is True
    assert point_in_polygon(5.0, 2.0, concave) is False
    assert point_in_polygon(0.5, 0.5, [[0.0, 0.0], [1.0, 1.0]]) is False


def test_clamp_to_bounds() -> None:
    bounds = {"x_min": -30.0, "x_max": 30.0, "z_min": -30.0, "z_max": 30.0}
    assert clamp_to_bounds(Position(x=-45.0, z=12.0), bounds) == Position(x=-30.0, z=12.0)
    assert clamp_to_bounds(Position(x=10.0, z=50.0), bounds) == Position(x=10.0, z=30.0)
    assert clamp_to_bounds(Position(x=5.0, z=-5.0), bounds) == Position(x=5.0, z=-5.0)


def test_move_towards() -> None:
    pos = Position(x=0.0, z=0.0)
    target = Position(x=3.0, z=4.0)
    next_pos, arrived = move_towards(pos, target, max_step=2.5)
    assert arrived is False
    assert math.isclose(next_pos.x, 1.5, rel_tol=1e-6)
    assert math.isclose(next_pos.z, 2.0, rel_tol=1e-6)

    final_pos, arrived_now = move_towards(next_pos, target, max_step=2.5)
    assert arrived_now is True
    assert final_pos == target

    tol_pos, arrived_tol = move_towards(
        Position(x=0.0, z=0.0),
        Position(x=1.1, z=0.0),
        max_step=1.0,
        arrive_tolerance=0.15,
    )
    assert arrived_tol is True
    assert tol_pos == Position(x=1.1, z=0.0)
