from backend.vision.models import RawDetection


def bbox_iou(box_a: list[float], box_b: list[float]) -> float:
    ax1, ay1, ax2, ay2 = box_a
    bx1, by1, bx2, by2 = box_b
    inter_x1 = max(ax1, bx1)
    inter_y1 = max(ay1, by1)
    inter_x2 = min(ax2, bx2)
    inter_y2 = min(ay2, by2)
    inter_area = max(0.0, inter_x2 - inter_x1) * max(0.0, inter_y2 - inter_y1)
    if inter_area <= 0.0:
        return 0.0
    area_a = max(0.0, ax2 - ax1) * max(0.0, ay2 - ay1)
    area_b = max(0.0, bx2 - bx1) * max(0.0, by2 - by1)
    union = area_a + area_b - inter_area
    return inter_area / union if union > 0.0 else 0.0


def nms_detections(
    detections: list[RawDetection], iou_threshold: float
) -> list[RawDetection]:
    ordered = sorted(detections, key=lambda d: d.confidence, reverse=True)
    kept: list[RawDetection] = []
    for det in ordered:
        if all(bbox_iou(det.bbox, k.bbox) <= iou_threshold for k in kept):
            kept.append(det)
    return kept


def fuse_persons(
    person_stage_dets: list[RawDetection],
    ppe_stage_dets: list[RawDetection],
    merge_iou: float,
) -> list[RawDetection]:
    primary = [d for d in person_stage_dets if d.role == "person"]
    secondary = [d for d in ppe_stage_dets if d.role == "person"]
    combined = list(primary)
    for sec in secondary:
        if all(bbox_iou(sec.bbox, p.bbox) <= merge_iou for p in combined):
            combined.append(sec)
    return nms_detections(combined, merge_iou)
