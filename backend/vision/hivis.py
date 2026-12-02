from typing import Any

import cv2
import numpy as np


def compute_hivis_ratio(
    image_bgr: np.ndarray,
    person_bbox: list[float],
    torso_y_range: list[float],
    hsv_ranges: list[dict[str, Any]],
) -> float:
    if image_bgr is None or image_bgr.size == 0 or not hsv_ranges:
        return 0.0
    h, w = image_bgr.shape[:2]
    x1, y1, x2, y2 = person_bbox
    px1 = max(0, min(w - 1, round(x1 * w)))
    px2 = max(px1 + 1, min(w, round(x2 * w)))
    person_h = max(0.0, y2 - y1)
    ty1 = y1 + float(torso_y_range[0]) * person_h
    ty2 = y1 + float(torso_y_range[1]) * person_h
    py1 = max(0, min(h - 1, round(ty1 * h)))
    py2 = max(py1 + 1, min(h, round(ty2 * h)))

    crop = image_bgr[py1:py2, px1:px2]
    if crop.size == 0:
        return 0.0

    hsv = cv2.cvtColor(crop, cv2.COLOR_BGR2HSV)
    combined_mask = np.zeros(hsv.shape[:2], dtype=np.uint8)
    for rng in hsv_ranges:
        lower = np.asarray(rng["lower"], dtype=np.uint8)
        upper = np.asarray(rng["upper"], dtype=np.uint8)
        mask = cv2.inRange(hsv, lower, upper)
        combined_mask = cv2.bitwise_or(combined_mask, mask)

    return float(np.count_nonzero(combined_mask)) / float(combined_mask.size)
