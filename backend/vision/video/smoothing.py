from collections import Counter


def smooth_track_statuses(
    statuses: list[str],
    window_frames: int,
    majority_ratio: float,
) -> list[str]:
    if not statuses:
        return []
    win = max(1, window_frames)
    half = win // 2
    n = len(statuses)
    smoothed: list[str] = []
    for idx in range(n):
        start = max(0, idx - half)
        end = min(n, idx + half + 1)
        window = statuses[start:end]
        known = [s for s in window if s != "unknown"]
        if not known:
            smoothed.append("unknown")
            continue
        counts = Counter(known)
        top_status, top_count = counts.most_common(1)[0]
        if (top_count / len(known)) >= majority_ratio:
            smoothed.append(top_status)
        else:
            smoothed.append(statuses[idx])
    return smoothed
