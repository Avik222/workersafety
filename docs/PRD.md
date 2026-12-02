# PRD: Worker Safety & Risk Monitoring System (Software-Only Simulation)

B.E. CSE(AIML) mini-project, AMC Engineering College. Solo build in Google Antigravity IDE.
Source of truth for behaviour. JSON shapes and endpoints live in `docs/API_CONTRACT.md`. Every tunable value lives in `config.yaml`.

## 1. Purpose

Workplace hazards are usually found after an incident. The synopsis proposes wearables, environmental sensors and cameras feeding an edge gateway (MQTT), ML hazard detection and a per-worker, per-zone, per-shift risk score, with instant alerts and an incident log. This project demonstrates that whole pipeline with **no hardware**: telemetry is simulated, PPE detection runs a pre-trained YOLOv8 model on real photos.

Target sites: construction (primary), factories, warehouses. The system warns and records; supervisors decide.

## 2. Non-goals

- No physical sensors, no real MQTT broker, no model training from scratch for PPE.
- No authentication, multi-site tenancy or mobile native app.
- No claim of field accuracy. Simulated data and a pre-trained model are demonstration material, not validation.

## 3. Users

| User | Need |
|---|---|
| Presenter (you) | A reliable live demo for the review: trigger hazards, upload a photo, show architecture and metrics |
| Supervisor (persona) | See who and where is at risk right now, get alerted, review the incident log |

## 4. System overview (maps to the synopsis architecture)

Sensing (simulated) -> Edge MQTT (in-process, MQTT-style topics) -> AI/CV & Risk Scoring -> Action (alerts, dashboard, SQLite incident log, trend views).

Backend: FastAPI. Frontend: React + Three.js. One config file. One SQLite file.

## 5. Views and functional requirements

### 5.1 View 1: 3D Digital Twin (main view)

Game-style isometric construction site (Three.js via `@react-three/fiber` + `@react-three/drei`), visually inspired by the supplied prototype image: pale blue-white ground, cyan translucent hologram elements, floating label tags.

| ID | Requirement |
|---|---|
| T1 | Scene contains a multi-story building frame, rotating tower crane, scaffolding, material stacks, perimeter fencing and light poles, all placed from `config.site.scene` |
| T2 | 3 translucent glowing danger zones from `config.site.zones`: Crane Swing Radius, Open Scaffolding Edge, Gas/Excavation Pit. Pulse faster and turn red when the zone's risk level is HIGH or CRITICAL. Each has a floating tag `<name> \| Risk: <score>` |
| T3 | 4 worker avatars (from `config.site.workers`) with floating badge `Worker #042 \| Score: 24 (LOW)`. Badge colour follows level. CRITICAL pulses red |
| T4 | Click a worker to select. Click the ground to send the selected worker walking there. Drag a worker to move them instantly (throttled). Movement is simulated by the backend, so zone breach is a backend fact |
| T5 | Orthographic isometric camera with limited orbit, pan and zoom |
| T6 | Simulated telemetry controls: site sliders (gas, heat, noise), per-worker heart-rate slider, helmet/vest toggles, Fall and SOS buttons, scenario buttons |
| T7 | Live scrolling MQTT-style message console (pause, topic filter) |
| T8 | Incident feed with acknowledge and clear. New HIGH/CRITICAL incident shows an alert banner, plays a buzzer tone (mute toggle) and vibrates where supported |
| T9 | HUD overlay: system title, site risk meter (segmented), mini live trend of site peak score |

### 5.2 View 2: AI Vision PPE & Danger-Zone Scanner

| ID | Requirement |
|---|---|
| V1 | Upload any construction photo (jpg, png, webp, size limit from config) |
| V2 | Draw custom danger zones by clicking polygon points on a canvas overlay. Multiple zones, undo, delete, cancel |
| V3 | Two-stage pre-trained YOLO pipeline downloaded from Hugging Face (no training): dedicated COCO person detector + PPE detector with per-class thresholds, HSV hi-vis vest heuristic, and head-region inference |
| V4 | Per person: helmet status, vest status (`worn`, `missing`, `unknown`), evidence label (`detected`, `violation_class`, `color_heuristic`, `inferred_absence`, `none`), whether standing in a drawn zone (feet point of the box), per-person risk score and level |
| V5 | Scene risk score and level from config weights. Violations list |
| V6 | Overlay boxes coloured by status (dashed outline for heuristic/inferred results), layer toggles, confidence slider, export annotated PNG |
| V7 | Optional "log violations to incident log" (source `vision`) |
| V8 | Honest model status: per-stage person and PPE model repos/states, fallback warning when person detector fails, "unknown" when uncertain |

### 5.3 View 3: Analytics & Architecture

| ID | Requirement |
|---|---|
| A1 | Architecture diagram of the layers from `config.architecture`, labelled simulated where applicable, with live message and incident counters |
| A2 | Risk timeline (site peak, shift score, per zone), incidents by type and severity, per-worker peaks |
| A3 | Benchmarks: literature figures cited in the synopsis ([3], [4]); hazard-classifier metrics on **synthetic** data with that label shown; measured runtime latency (risk scoring, alert latency, vision inference p50/p95); the vision model's self-reported metrics only if stated in its model card, otherwise "Not reported" |

## 6. Risk model

Defined by `config.risk`. All numbers below are config values.

**Worker score (0 to 100)** = sum of components, clamped, then raised to event floors.

| Component | Points | Rule |
|---|---|---|
| gas | weights.gas | linear from `thresholds.gas_ppm.safe` (0 points) to `.critical` (full) |
| heat | weights.heat | same for `heat_c` |
| noise | weights.noise | same for `noise_db` |
| heart_rate | weights.heart_rate | same for `heart_rate_bpm` |
| zone_breach | weights.zone_breach x zone.breach_severity | worker inside a danger zone |
| ppe | weights.ppe | helmet off adds `ppe_missing_share.helmet`, vest off adds `.vest`, as a share of the weight |

Gas, heat and noise use the worker's **effective** reading: the site slider value times the containing zone's `exposure_gain` for that metric (1.0 outside zones), plus seeded jitter.
Event floors: active fall sets score to at least `event_floors.fall`; active SOS at least `event_floors.sos`.
Levels: LOW below `moderate_min`, MODERATE below `high_min`, HIGH below `critical_min`, else CRITICAL.

**Zone score** = clamp(`zone.base_risk` + environmental components using the zone's effective environment x `zone.env_weight` + `zone.occupant_weight` x highest occupant score).

**Shift score** = mean of the site peak worker score over the last `site.shift_window_ticks` ticks.

**Hazard classifier (scikit-learn)**: a RandomForest trained on synthetic labelled samples generated by `backend/ml`. It outputs `ml_probability` per worker as a second opinion and drives the benchmark comparison against the rule threshold. Its metrics measure agreement with synthetic labels, not real-world accuracy, and are labelled that way everywhere.

## 7. Alerts and incidents

Incident triggers (cooldown per worker and type from `config.alerts.cooldown_seconds`):

| Trigger | Type |
|---|---|
| Worker level rises into a level listed in `alerts.log_levels` | `risk_level` |
| Fall activated | `fall` |
| SOS activated | `sos` |
| Worker enters a danger zone | `zone_breach` |
| Effective environment crosses `alerts.exceedance` | `gas_exceedance`, `heat_exceedance`, `noise_exceedance` |
| Helmet or vest removed | `ppe_violation` |
| Vision scan violation, when logging is on | `ppe_violation` or `zone_breach` with source `vision` |

Alert latency = time from the command that caused the change to the incident insert. It is measured, stored and shown.

## 8. Data

- SQLite `data/incidents.db`, table `incidents` (schema in the API contract).
- Model weights cached under `models/` (git-ignored). Uploaded images are processed in memory and are not stored.
- Hazard classifier artifact and metrics under `models/`.

## 9. Non-functional requirements

| Area | Requirement |
|---|---|
| Config | No hardcoded thresholds anywhere. `config.yaml` is validated by tests |
| Determinism | Simulation seeded from `app.seed`; tests use an injectable clock |
| Performance | Twin stays interactive at `tick_hz` with 4 workers. Vision scan on CPU for a typical photo completes in a few seconds |
| Resilience | UI reconnects the WebSocket automatically and falls back to polling. Vision tab works without the twin and vice versa |
| Quality | `pytest`, `ruff`, `tsc --noEmit`, `npm run build`, `vitest` all pass after every increment |
| Licensing | Ultralytics is AGPL-3.0 and Hugging Face weights carry their own licences. README records both and says this is an academic demo |

## 10. Acceptance criteria (final)

1. `make test` and the frontend checks pass on a clean checkout.
2. Triggering "Gas leak" on the twin raises a worker to HIGH or CRITICAL, shows the alert banner, writes an incident, and the incident appears in Analytics.
3. Dragging a worker into the Crane Swing Radius raises their score by the zone-breach component and logs a `zone_breach` incident.
4. A real construction photo uploaded in the Scanner returns persons with helmet/vest status, and a worker standing inside a hand-drawn zone is flagged.
5. Analytics shows the architecture diagram, charts from live data, and benchmarks with the synthetic and "not reported" labels intact.
6. `docs/DEMO_SCRIPT.md` can be followed start to finish in about 5 minutes.

## 11. Increment plan

| # | Increment | Result |
|---|---|---|
| 1 | Scaffold | Repo, config, health endpoint, frontend shell with 3 tabs |
| 2 | Core engine | Risk scoring, geometry, simulator, scenarios, ML hazard classifier |
| 3 | API and persistence | REST, WebSocket stream, MQTT-style bus, alert engine, SQLite incidents |
| 4 | 3D Digital Twin | Scene, zones, avatars, badges, click-to-move and drag |
| 5 | Twin controls | HUD, sliders, scenarios, MQTT console, incident feed, alert banner and buzzer |
| 6 | Vision backend | Hugging Face YOLOv8 PPE model, association, scoring, scan endpoint |
| 7 | Scanner UI | Upload, zone drawing, overlays, results, export |
| 8 | Analytics and finish | Analytics endpoints and tab, architecture diagram, benchmarks, demo script, final QA |

## 12. Known limitations (to state in the presentation)

- All wearable and environmental data is simulated; sensor drift, connectivity loss and comfort issues from the problem statement are discussed but not tested.
- The PPE model and COCO person detector are pre-trained on public datasets; they can fail under dust, glare, night, occlusion and unusual camera angles. Colour-heuristic vests and inferred-absence helmets carry lower certainty and are tagged explicitly (`color_heuristic`, `inferred_absence`), while "unknown" is shown when the pipeline cannot tell.
- Zone drawn in an image uses the feet point of each person box on a flat 2D image, with no depth reasoning.
- Hazard-classifier metrics are measured against synthetic labels.
