from dataclasses import dataclass

from backend.vision.video.models import PpeEvidence, VideoEvent, VideoEventType


@dataclass
class TrackFrameObservation:
    t: float
    helmet: str
    vest: str
    helmet_evidence: PpeEvidence
    vest_evidence: PpeEvidence
    zone_ids: list[str]
    confidence: float


def _merge_and_filter_runs(
    timestamps: list[float],
    confidences: list[float],
    evidences: list[PpeEvidence | None],
    sample_interval_s: float,
    min_duration_s: float,
    merge_gap_s: float,
) -> list[tuple[float, float, float, PpeEvidence | None]]:
    if not timestamps:
        return []

    raw_runs: list[tuple[float, float, list[float], list[PpeEvidence | None]]] = []
    start_t = timestamps[0]
    end_t = timestamps[0] + sample_interval_s
    run_confs = [confidences[0]]
    run_evs = [evidences[0]]

    for idx in range(1, len(timestamps)):
        t = timestamps[idx]
        gap = t - end_t
        if gap <= merge_gap_s + 1e-6:
            end_t = t + sample_interval_s
            run_confs.append(confidences[idx])
            run_evs.append(evidences[idx])
        else:
            raw_runs.append((start_t, end_t, run_confs, run_evs))
            start_t = t
            end_t = t + sample_interval_s
            run_confs = [confidences[idx]]
            run_evs = [evidences[idx]]

    raw_runs.append((start_t, end_t, run_confs, run_evs))

    episodes: list[tuple[float, float, float, PpeEvidence | None]] = []
    for s_t, e_t, confs, evs in raw_runs:
        if (e_t - s_t) + 1e-6 >= min_duration_s:
            max_conf = round(max(confs), 4)
            chosen_ev = next((ev for ev in evs if ev is not None), None)
            episodes.append((round(s_t, 3), round(e_t, 3), max_conf, chosen_ev))
    return episodes


def build_episodes_and_dwell(
    track_id: int,
    observations: list[TrackFrameObservation],
    sample_interval_s: float,
    min_duration_s: float,
    merge_gap_s: float,
) -> tuple[list[VideoEvent], dict[str, float]]:
    events: list[VideoEvent] = []

    no_helmet_ts: list[float] = []
    no_helmet_confs: list[float] = []
    no_helmet_evs: list[PpeEvidence | None] = []

    no_vest_ts: list[float] = []
    no_vest_confs: list[float] = []
    no_vest_evs: list[PpeEvidence | None] = []

    zone_frames: dict[str, list[tuple[float, float]]] = {}

    for obs in observations:
        if obs.helmet == "missing":
            no_helmet_ts.append(obs.t)
            no_helmet_confs.append(obs.confidence)
            no_helmet_evs.append(obs.helmet_evidence)
        if obs.vest == "missing":
            no_vest_ts.append(obs.t)
            no_vest_confs.append(obs.confidence)
            no_vest_evs.append(obs.vest_evidence)
        for zid in obs.zone_ids:
            zone_frames.setdefault(zid, []).append((obs.t, obs.confidence))

    for ev_type, ts_list, conf_list, ev_list in (
        ("no_helmet", no_helmet_ts, no_helmet_confs, no_helmet_evs),
        ("no_vest", no_vest_ts, no_vest_confs, no_vest_evs),
    ):
        typed: VideoEventType = ev_type
        for s_t, e_t, max_conf, chosen_ev in _merge_and_filter_runs(
            ts_list,
            conf_list,
            ev_list,
            sample_interval_s,
            min_duration_s,
            merge_gap_s,
        ):
            events.append(
                VideoEvent(
                    type=typed,
                    track_id=track_id,
                    start_t=s_t,
                    end_t=e_t,
                    confidence=max_conf,
                    evidence=chosen_ev,
                )
            )

    zone_dwell_s: dict[str, float] = {}
    for zid, items in zone_frames.items():
        zone_dwell_s[zid] = round(len(items) * sample_interval_s, 3)
        z_ts = [item[0] for item in items]
        z_confs = [item[1] for item in items]
        z_evs: list[PpeEvidence | None] = [None] * len(items)
        for s_t, e_t, max_conf, _ in _merge_and_filter_runs(
            z_ts,
            z_confs,
            z_evs,
            sample_interval_s,
            min_duration_s,
            merge_gap_s,
        ):
            events.append(
                VideoEvent(
                    type="in_danger_zone",
                    track_id=track_id,
                    start_t=s_t,
                    end_t=e_t,
                    zone_id=zid,
                    confidence=max_conf,
                )
            )

    events.sort(key=lambda e: (e.start_t, e.track_id, e.type))
    return events, zone_dwell_s
