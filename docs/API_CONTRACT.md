# API Contract: Worker Safety & Risk Monitoring System

Single source of truth for endpoints, JSON shapes, enums and stream messages. Behaviour is in `docs/PRD.md`. Values marked `config` come from `config.yaml`.

## 0. Conventions

- Base URL: `http://localhost:8000/api/v1` (prefix from `config.app.api_prefix`). WebSocket: `ws://localhost:8000/api/v1/ws/stream` (`config.api.ws_path`).
- JSON, snake_case. Timestamps are ISO 8601 UTC with `Z`. World coordinates are metres on the ground plane: `x` east, `z` south, `y` is up and never sent.
- Config files use `[x, z]` arrays for points. The API always uses `{"x": 0.0, "z": 0.0}`.
- Worker ids are strings (`"042"`). The display name is `Worker #042`.
- Scores are integers 0 to 100.

### Enums

| Name | Values |
|---|---|
| RiskLevel | `LOW`, `MODERATE`, `HIGH`, `CRITICAL` |
| ZoneType | `crane_swing`, `scaffold_edge`, `gas_pit` |
| IncidentType | `risk_level`, `fall`, `sos`, `zone_breach`, `gas_exceedance`, `heat_exceedance`, `noise_exceedance`, `ppe_violation` |
| IncidentSource | `twin`, `vision` |
| WorkerEventType | `fall`, `sos` |
| MoveMode | `walk`, `teleport` |
| PpeStatus | `worn`, `missing`, `unknown` |
| PpeEvidence | `detected`, `violation_class`, `color_heuristic`, `inferred_absence`, `none` |
| ComponentName | `gas`, `heat`, `noise`, `heart_rate`, `zone_breach`, `ppe` |
| VisionModelState | `not_loaded`, `loading`, `loaded`, `fallback`, `unavailable` |

### Error shape (all non-2xx)

```json
{"error": {"code": "validation_error", "message": "Human readable text", "details": {}}}
```

| HTTP | code |
|---|---|
| 404 | `not_found` |
| 413 | `payload_too_large` |
| 415 | `unsupported_media` |
| 422 | `validation_error` |
| 503 | `model_unavailable` |
| 500 | `internal_error` |

## 1. Shared objects

### Position, Environment

```json
{"x": -3.0, "z": 13.0}
{"gas_ppm": 4.0, "heat_c": 31.0, "noise_db": 68.0}
```

### Sensors (per worker, effective readings)

```json
{
  "heart_rate_bpm": 82,
  "gas_ppm": 4.2,
  "heat_c": 31.1,
  "noise_db": 68.7,
  "fall_detected": false,
  "sos_pressed": false,
  "helmet_on": true,
  "vest_on": true
}
```

### Risk

```json
{
  "score": 24,
  "level": "LOW",
  "components": {"gas": 0.0, "heat": 0.0, "noise": 0.0, "heart_rate": 0.0, "zone_breach": 0.0, "ppe": 0.0},
  "ml_probability": 0.08
}
```

`components` are points before clamping and floors. `ml_probability` is `null` when the hazard model file is missing.

### Worker

```json
{
  "id": "042",
  "name": "Worker #042",
  "position": {"x": -3.0, "z": 13.0},
  "target": null,
  "zone_id": null,
  "sensors": {},
  "risk": {},
  "active_alerts": []
}
```

`target` is `null` or a Position while walking. `zone_id` is the first zone in config order whose circle contains the worker, else `null`. `active_alerts` lists IncidentType values currently true for the worker.

### Zone

```json
{
  "id": "zone_pit",
  "name": "Gas / Excavation Pit",
  "type": "gas_pit",
  "center": {"x": -12.0, "z": -18.0},
  "radius": 6.5,
  "risk": {"score": 18, "level": "LOW"},
  "occupants": ["042"],
  "environment": {"gas_ppm": 12.0, "heat_c": 34.1, "noise_db": 68.0}
}
```

### SiteState

```json
{
  "ts": "2026-11-27T09:30:00.250Z",
  "tick": 1042,
  "scenario": null,
  "environment": {"gas_ppm": 4.0, "heat_c": 31.0, "noise_db": 68.0},
  "workers": [],
  "zones": [],
  "site": {"peak_worker_score": 24, "shift_score": 21.4, "level": "LOW", "workers_at_risk": 0}
}
```

`environment` holds the slider (base) values. `workers_at_risk` counts workers at or above HIGH. `site.level` is the level of `peak_worker_score`. `scenario` is the last applied scenario name or `null`.

### MqttMessage (simulated, in-process, no broker)

```json
{
  "topic": "site/site01/worker/042/telemetry",
  "qos": 0,
  "ts": "2026-11-27T09:30:00.250Z",
  "payload": {}
}
```

Topics (site id from `config.simulation.site_id`):

| Topic | Payload |
|---|---|
| `site/{site}/worker/{id}/telemetry` | `{"position": Position, "sensors": Sensors}` |
| `site/{site}/worker/{id}/risk` | `{"score": int, "level": RiskLevel, "zone_id": str or null}` |
| `site/{site}/zone/{zone_id}/telemetry` | `{"environment": Environment, "risk": {"score": int, "level": RiskLevel}}` |
| `site/{site}/alerts` | Incident object |

Telemetry, risk and zone messages are published every `config.simulation.telemetry_every_ticks` ticks. Alerts are published immediately.

### Incident

```json
{
  "id": 17,
  "ts": "2026-11-27T09:30:02.100Z",
  "type": "risk_level",
  "severity": "CRITICAL",
  "source": "twin",
  "worker_id": "042",
  "zone_id": "zone_pit",
  "score": 87,
  "message": "Worker #042 reached CRITICAL (87) in Gas / Excavation Pit",
  "details": {},
  "acknowledged": false,
  "alert_latency_ms": 12.4
}
```

`worker_id`, `zone_id`, `score`, `alert_latency_ms` may be `null`. For `source: "vision"`, `worker_id` is `null` and `details` holds `{"person_id": 2, "violation": "no_helmet", "confidence": 0.81}`.

SQLite table `incidents`:

| Column | Type |
|---|---|
| id | INTEGER PRIMARY KEY AUTOINCREMENT |
| ts | TEXT (ISO UTC) |
| type | TEXT |
| severity | TEXT |
| source | TEXT |
| worker_id | TEXT NULL |
| zone_id | TEXT NULL |
| score | INTEGER NULL |
| message | TEXT |
| details | TEXT (JSON) |
| acknowledged | INTEGER (0 or 1) |
| alert_latency_ms | REAL NULL |

Indexes on `ts`, `type`, `severity`.

## 2. Endpoints

### 2.1 System

| Method | Path | Response |
|---|---|---|
| GET | `/health` | Health |
| GET | `/config/public` | PublicConfig |

Health:

```json
{"status": "ok", "version": "1.0.0", "db": "ok", "hazard_model": "loaded", "vision_model": "not_loaded"}
```

`db`: `ok` or `error`. `hazard_model`: `loaded` or `missing`. `vision_model`: VisionModelState.

PublicConfig (nothing secret, nothing the UI should hardcode):

```json
{
  "app": {"name": "Worker Safety & Risk Monitoring System", "version": "1.0.0"},
  "simulation": {"site_id": "site01", "tick_hz": 4, "history_ticks": 240, "mqtt_log_size": 200},
  "sensor_ranges": {"gas_ppm": {"min": 0, "max": 200, "step": 1, "unit": "ppm"}},
  "environment_defaults": {"gas_ppm": 4, "heat_c": 31, "noise_db": 68},
  "site": {
    "bounds": {"x_min": -30, "x_max": 30, "z_min": -30, "z_max": 30},
    "zones": [{"id": "zone_crane", "name": "Crane Swing Radius", "type": "crane_swing", "center": {"x": 14, "z": -10}, "radius": 10, "color": "#f59e0b"}],
    "workers": [{"id": "042", "name": "Worker #042", "color": "#38bdf8"}],
    "scene": {}
  },
  "risk": {"weights": {}, "thresholds": {}, "levels": {"moderate_min": 35, "high_min": 60, "critical_min": 80}},
  "alerts": {"log_levels": ["HIGH", "CRITICAL"]},
  "scenarios": [{"name": "gas_leak", "label": "Gas leak", "description": "..."}],
  "vision": {"conf_default": 0.35, "conf_range": {"min": 0.05, "max": 0.95, "step": 0.05}, "max_upload_mb": 10, "allowed_types": ["image/jpeg", "image/png", "image/webp"], "max_zones": 8, "max_points_per_zone": 64}
}
```

`site.scene` is the `config.site.scene` block with points converted to `{x, z}`.

### 2.2 Digital twin

| Method | Path | Body | Response |
|---|---|---|---|
| GET | `/site/state` | none | SiteState |
| POST | `/site/reset` | none | SiteState |
| PUT | `/site/environment` | `{"gas_ppm"?, "heat_c"?, "noise_db"?}` | SiteState |
| PUT | `/workers/{id}/sensors` | `{"heart_rate_bpm"?, "helmet_on"?, "vest_on"?}` | Worker |
| POST | `/workers/{id}/move` | `{"x": float, "z": float, "mode": "walk"}` | Worker |
| POST | `/workers/{id}/events` | `{"type": "fall", "active": true}` | Worker |
| GET | `/scenarios` | none | `[{"name","label","description"}]` |
| POST | `/scenarios/{name}/apply` | none | SiteState |

Rules: values are validated against `sensor_ranges` (422 on violation). Move targets outside `site.bounds` are clamped. `mode` defaults to `walk`. Unknown worker or scenario is 404. A worker with an active fall does not move. Applying a scenario with `reset: true` first resets the site.

### 2.3 Incidents

| Method | Path | Notes | Response |
|---|---|---|---|
| GET | `/incidents` | query `limit` (default 50, max 500), `offset`, `type`, `severity`, `source`, `acknowledged` | `{"items": [Incident], "total": int}` newest first |
| POST | `/incidents/{id}/acknowledge` | | Incident |
| DELETE | `/incidents` | clears all | `{"deleted": int}` |

### 2.4 Analytics

| Method | Path | Response |
|---|---|---|
| GET | `/analytics/summary` | AnalyticsSummary |
| GET | `/analytics/benchmarks` | Benchmarks |
| GET | `/analytics/architecture` | Architecture |

AnalyticsSummary:

```json
{
  "generated_at": "2026-11-27T09:31:00Z",
  "totals": {"incidents": 12, "unacknowledged": 4},
  "by_type": {"risk_level": 4, "sos": 1},
  "by_severity": {"HIGH": 5, "CRITICAL": 3},
  "by_source": {"twin": 11, "vision": 1},
  "history": [
    {"tick": 1000, "ts": "2026-11-27T09:30:00Z", "site_peak": 24, "shift_score": 21.4, "zones": {"zone_crane": 12, "zone_scaffold": 15, "zone_pit": 18}}
  ],
  "worker_stats": [{"worker_id": "042", "name": "Worker #042", "peak_score": 87, "mean_score": 41.2, "incidents": 5}]
}
```

`history` holds up to `simulation.history_ticks` entries from the simulator ring buffer. `by_type`, `by_severity`, `by_source` include only keys with count above 0. `mean_score` is over the same history window.

Benchmarks:

```json
{
  "literature": [{"ref": "[3]", "name": "YOLOX-m PPE detector (CHVG, 1,699 images, 8 classes)", "metric": "mAP", "value": 89.84, "unit": "%", "note": "about 3.6 points above YOLOv5x"}],
  "hazard_model": {
    "available": true,
    "trained_on": "synthetic",
    "n_train": 4500,
    "n_test": 1500,
    "precision": 0.0,
    "recall": 0.0,
    "f1": 0.0,
    "false_alarm_rate": 0.0,
    "rule_baseline": {"precision": 0.0, "recall": 0.0, "f1": 0.0, "false_alarm_rate": 0.0},
    "caveat": "Measured against synthetic labels, not real incidents."
  },
  "runtime": {
    "risk_scoring_ms": {"n": 0, "p50": null, "p95": null},
    "alert_latency_ms": {"n": 0, "p50": null, "p95": null},
    "vision_inference_ms": {"n": 0, "p50": null, "p95": null}
  },
  "vision_model": {"repo_id": null, "state": "not_loaded", "reported_metrics": null, "source_url": null},
  "vision_eval": null
}
```

`vision_eval` is `null` or `{"n_images": int, "kind": "count_proxy", "note": str, "settings": {}, "metrics": {}}` from `models/vision_eval.json`, labelled as count-based proxies on hand-verified images.

The zeros above are placeholders in this document; real values come from `models/hazard_metrics.json` and live measurement. `percentiles` are `null` when `n` is 0. `hazard_model.available` is `false` and metric fields are `null` when the file is missing.

Architecture (built from `config.architecture`, plus live counters):

```json
{
  "layers": [
    {"id": "sensing", "title": "Sensing", "status": "simulated", "nodes": ["Helmet and wristband (heart rate, fall, SOS)"]}
  ],
  "flows": [{"from": "sensing", "to": "edge", "label": "telemetry"}],
  "live": {"messages_total": 5231, "messages_per_sec": 18.5, "incidents_total": 12}
}
```

### 2.5 Vision

| Method | Path | Notes | Response |
|---|---|---|---|
| GET | `/vision/status` | | VisionStatus |
| POST | `/vision/warmup` | loads the model (idempotent) | VisionStatus |
| POST | `/vision/scan` | multipart form | ScanResult |

VisionStatus:

```json
{
  "state": "loaded",
  "repo_id": "leeyunjai/yolo11-ppe",
  "filename": "ppe-11s.pt",
  "is_fallback": false,
  "ppe_capable": true,
  "classes": {"person": "person", "helmet": "helmet", "no_helmet": "no-helmet", "vest": "vest", "no_vest": "no-vest"},
  "message": null,
  "pipeline": {
    "person_detector": {"repo_id": "Ultralytics/YOLOv8", "filename": "yolov8s.pt", "state": "loaded"},
    "ppe_detector": {"repo_id": "leeyunjai/yolo11-ppe", "filename": "ppe-11s.pt", "state": "loaded"}
  }
}
```

`classes` maps canonical roles to the model's own class names, only for roles the model has. `message` explains failures or fallback (for example "PPE model unavailable, using person-only fallback").

Scan request: `multipart/form-data`

| Field | Type | Notes |
|---|---|---|
| `image` | file | `allowed_types`, size at most `max_upload_mb` |
| `zones` | text, JSON | `[{"id": "z1", "name": "Danger zone 1", "points": [[0.1, 0.2], [0.4, 0.2], [0.3, 0.6]]}]`, normalized 0 to 1, at least 3 points, up to `max_zones` and `max_points_per_zone`. Optional (default `[]`) |
| `conf` | text, float | optional, within `conf_range` |
| `log_incidents` | text, `true` or `false` | optional, default `false` |

ScanResult:

```json
{
  "image": {"width": 1280, "height": 720},
  "model": {"repo_id": "baskarmother/yolov8-ppe-construction", "is_fallback": false, "ppe_capable": true},
  "conf": 0.35,
  "inference_ms": 412.5,
  "timings": {"person_ms": 180.2, "ppe_ms": 210.4, "post_ms": 21.9},
  "detections": [
    {"id": 0, "role": "person", "label": "person", "confidence": 0.91, "bbox": [0.31, 0.22, 0.45, 0.88], "person_id": 0}
  ],
  "persons": [
    {
      "id": 0,
      "bbox": [0.31, 0.22, 0.45, 0.88],
      "confidence": 0.91,
      "helmet": "worn",
      "helmet_evidence": "detected",
      "vest": "missing",
      "vest_evidence": "violation_class",
      "zone_ids": ["z1"],
      "risk": {"score": 65, "level": "HIGH"}
    }
  ],
  "zones": [{"id": "z1", "name": "Danger zone 1", "person_ids": [0], "risk": {"score": 65, "level": "HIGH"}}],
  "violations": [
    {"person_id": 0, "type": "no_vest", "evidence": "violation_class", "confidence": 0.74},
    {"person_id": 0, "type": "in_danger_zone", "zone_id": "z1", "confidence": 0.91}
  ],
  "scene": {"score": 65, "level": "HIGH", "person_count": 1, "violation_count": 2},
  "logged_incidents": 0
}
```

- `bbox` is `[x1, y1, x2, y2]` normalized to the decoded image (EXIF orientation applied).
- `role` is one of `person`, `helmet`, `no_helmet`, `vest`, `no_vest`, `other`. `person_id` is set on PPE detections assigned to a person, else `null`.
- Violation `type` is `no_helmet`, `no_vest` or `in_danger_zone`. `unknown` status is never a violation. `zone_id` appears only on `in_danger_zone`. `confidence` is the detection confidence behind the violation (the person's confidence for `in_danger_zone`).
- A zone entry's `risk` is the highest person risk inside it, or `{"score": 0, "level": "LOW"}` when empty.
- No persons: `persons` empty, scene score 0, level `LOW`.
- Errors: 415 unsupported type or undecodable image, 413 too large, 422 bad zones or conf, 503 model could not be loaded (message explains next steps).

### 2.6 Video Analysis

- `POST /vision/video`: multipart `video` (file), `zones` (JSON string, same schema and limits as `/vision/scan`), `conf` (optional float within `vision.conf_range`), `sample_fps` (optional float within `video.sample_fps_range`), `log_incidents` (`"true"`/`"false"`, default `"false"`). Returns `202` `{"job_id": str}`.
  - Errors: `413` (`payload_too_large`) over `video.max_upload_mb`, `415` (`unsupported_media`) unsupported content type or undecodable video, `422` (`validation_error`) bad zones/conf/sample_fps or duration over `video.max_duration_s` (includes limit in `details`), `503` (`model_unavailable`).
- `GET /vision/video/{job_id}`: returns `{"job_id": str, "state": "queued"|"running"|"done"|"failed"|"cancelled", "progress": {"processed_frames": int, "total_frames": int}, "error": str|null, "result": VideoResult|null}`. Returns `404` (`not_found`) for unknown `job_id`.
- `DELETE /vision/video/{job_id}`: cancels a running job and discards results. Returns `{"ok": true, "job_id": str}` or `404` (`not_found`).
- `VideoResult`:
  - `video`: `{"duration_s": float, "fps": float, "width": int, "height": int, "sample_fps": float, "sampled_frames": int}`
  - `frames`: `[{"t": float, "persons": [{"track_id": int, "bbox": [x1, y1, x2, y2], "helmet": PpeStatus, "vest": PpeStatus, "helmet_evidence": PpeEvidence, "vest_evidence": PpeEvidence, "zone_ids": [str], "risk": {"score": int, "level": RiskLevel}}], "ppe_boxes": [{"role": str, "bbox": [x1, y1, x2, y2], "confidence": float}]}]`
  - `tracks`: `[{"id": int, "first_t": float, "last_t": float, "frames": int, "helmet": PpeStatus, "vest": PpeStatus, "helmet_evidence": PpeEvidence, "vest_evidence": PpeEvidence, "zone_dwell_s": {zone_id: float}, "peak_score": int, "level": RiskLevel}]`
  - `events`: `[{"type": "no_helmet"|"no_vest"|"in_danger_zone", "track_id": int, "start_t": float, "end_t": float, "zone_id"?: str, "confidence": float, "evidence"?: PpeEvidence}]`
  - `summary`: `{"unique_persons": int, "violation_episodes": int, "violations_by_type": {type: int}, "peak_scene_score": int, "total_zone_dwell_s": float, "mean_scene_score": float}`
  - `model`: same shape as `ScanResult.model`
  - `timings`: `{"total_s": float, "per_frame_ms_p50": float}`

## 3. WebSocket `/ws/stream`

Server to client only. The server may ignore any client message. Each frame is `{"type": ..., "data": ...}`.

| type | data | When |
|---|---|---|
| `hello` | `{"api_version": "1.0", "tick_hz": 4, "site_id": "site01"}` | once on connect |
| `state` | SiteState | every tick |
| `mqtt` | MqttMessage | when published |
| `incident` | Incident | when an incident is created, or acknowledged (updated copy) |

Clients reconnect with backoff. If the socket cannot connect, the UI polls `GET /site/state` every `1 / tick_hz` seconds.

## 4. Change log

| Date | Change |
|---|---|
| initial | First version |
| 2026-12-02 | Increment 11: two-stage vision pipeline (`VisionStatus.pipeline`, `ScannedPerson.helmet_evidence`/`vest_evidence`, `Violation.evidence`, `ScanResult.timings`, `Benchmarks.vision_eval`, `PpeEvidence` enum) |
| 2026-12-13 | Increment 13: async video analysis (`POST /vision/video`, `GET /vision/video/{job_id}`, `DELETE /vision/video/{job_id}`, `VideoResult`, `config/public` `vision.video` limits) |
| 2026-12-13 | Increment 18: mobile pairing info (`GET /mobile/pairing-info` returning `urls`, `pin_required`, `qr_svg`) |


### Increment 1: Easy Phone Connection & Supervisor Auth

- **Supervisor Authentication**: All `/api/v1/*` endpoints and `/api/v1/ws/stream` (except `/api/v1/health`, `/api/v1/config/public`, and `/api/v1/mobile/*`) require the startup-generated supervisor key via `X-Supervisor-Key` header or `?key=` query parameter. Missing/invalid keys return `401 unauthorized` (or WebSocket close `4401`).
- **Pairing (`POST /api/v1/mobile/pair`)**: Accepts `pair_token` (from QR) or `code` (6-digit manual fallback), single-use, short-lived (`config.mobile.pairing_token_ttl_s`), rate-limited (`429 rate_limited`).
- **Pairing Step (`POST /api/v1/mobile/pairing-step`)**: Public endpoint for the phone to report `phone_opened`, `worker_chosen`, and `connected` steps.
- **Pairing Info (`GET /api/v1/mobile/pairing-info`)**: Returns `tunnel_url`, `lan_adapters` (with adapter name, IP, URL), `selected_url`, `pair_token`, `manual_code`, `expires_in_s`, `step`, `step_worker_id`, `firewall_command`, and `qr_svg`.
- **Connection Test (`GET /api/v1/mobile/connection-test`)**: Checks `server`, `tunnel`, `websocket`, and `phone` status, returning `{ok, checks: [{name, ok, detail, fix}]}`.
- **Mobile WebSocket (`WS /api/v1/mobile/ws`)**: Accepts `last_alert_id` query parameter to replay missed alerts once on reconnect.
