# Worker Safety & Risk Monitoring System

Software-only simulation of a construction site Digital Twin, AI Vision PPE & Danger-Zone Scanner, and Risk Analytics HUD (no hardware).

## Architecture

Simulated Sensing -> In-process Edge MQTT Bus -> AI / CV (YOLOv8 + scikit-learn) & Rule-Based Risk Scoring -> Action (Live HUD, Alerts, SQLite Incident Log, Analytics).

## Setup

Create the Python virtual environment, install backend dependencies, and install frontend packages:

```bash
python -m venv .venv
# Windows PowerShell:
.venv\Scripts\pip install -r requirements.txt
# macOS / Linux:
.venv/bin/pip install -r requirements.txt

cd frontend
npm install
```

## How to run

Use `make <target>` if `make` is installed, or run the equivalent plain commands from the repository root:

| Target | `make` command | Plain command (Windows / cross-platform) |
|---|---|---|
| `setup` | `make setup` | `python -m venv .venv && .venv\Scripts\pip install -r requirements.txt && cd frontend && npm install` |
| `api` | `make api` | `.venv\Scripts\python -m uvicorn backend.main:app --host 0.0.0.0 --port 8000 --reload` |
| `ui` | `make ui` | `cd frontend && npm run dev` |
| `test` | `make test` | `.venv\Scripts\python -m pytest -q` |
| `lint` | `make lint` | `.venv\Scripts\ruff check .` |
| `fe-check` | `make fe-check` | `cd frontend && npx tsc --noEmit && npm run build && npm test` |
| `train-ml` | `make train-ml` | `.venv\Scripts\python -m backend.ml.train` |
| `smoke-api` | `make smoke-api` | `.venv\Scripts\python -m scripts.smoke_api` |
| `warmup-vision` | `make warmup-vision` | `.venv\Scripts\python -m backend.vision.warmup` |
| `smoke-e2e` | `make smoke-e2e` | `.venv\Scripts\python -m scripts.smoke_e2e` |
| `all` | `make all` | Run `test`, `lint`, and `fe-check` |

## API quick reference

Full endpoint, payload, enum, and WebSocket frame specifications are in [docs/API_CONTRACT.md](docs/API_CONTRACT.md):

- System: `GET /api/v1/health`, `GET /api/v1/config/public`
- Digital Twin: `GET /api/v1/site/state`, `POST /api/v1/site/reset`, `PUT /api/v1/site/environment`, `PUT /api/v1/workers/{id}/sensors`, `POST /api/v1/workers/{id}/move`, `POST /api/v1/workers/{id}/events`, `GET /api/v1/scenarios`, `POST /api/v1/scenarios/{name}/apply`
- Incidents: `GET /api/v1/incidents`, `POST /api/v1/incidents/{id}/acknowledge`, `DELETE /api/v1/incidents`
- Stream: `WS /api/v1/ws/stream` (`hello`, `state`, `mqtt`, `incident` frames)

## How to resume

1. Read the **Progress log** below to see which increments are complete.
2. Read `docs/PRD.md`, `docs/API_CONTRACT.md`, and `config.yaml` before starting the next increment.

## Demo script

Follow the 5-minute live walkthrough in [docs/DEMO_SCRIPT.md](docs/DEMO_SCRIPT.md). Captured fallback screenshots of all three views are in `docs/screenshots/` (`twin.png`, `scanner.png`, `analytics.png`).

## Objectives to features

| Synopsis Objective | Where Shown |
|---|---|
| Monitor environmental & physiological risk | **Digital Twin** (`EnvironmentPanel`, `WorkerPanel`, `Hud`, `MqttConsole`) |
| Detect unsafe acts & danger-zone breaches | **Digital Twin** (`DangerZone`, `WorkerAvatar` walk/drag) & **Vision Scanner** (`ZoneCanvas`, YOLOv8 PPE & polygon check) |
| Real-time alerting & wearable feedback | **Digital Twin** (`AlertBanner`, `lib/buzzer.ts` Web Audio + vibration, `IncidentFeed`) |
| Quantitative risk scoring & ML second opinion | **Backend** (`backend/core/risk.py`, `backend/ml/predictor.py`, `backend/vision/scoring.py`) & **WorkerPanel** / **ResultsPanel** |
| Persistent incident logging & audit trail | **SQLite** (`data/incidents.db`) + **IncidentFeed** + **Analytics** (`BarList`, `SegmentBar`, `WorkerStatsTable`) |
| Reduce response latency & benchmark honestly | **Analytics & Architecture** (`ArchitectureDiagram`, `BenchmarkPanel` with runtime `p50`/`p95`, synthetic caveat & cited literature) |

## Results

- **Literature benchmarks (external datasets, not measured here)**:
  - `[3]` YOLOX-m PPE detector (CHVG, 1,699 images, 8 classes): **89.84% mAP** (`config.yaml` / `GET /api/v1/analytics/benchmarks`).
  - `[4]` SD-YOLOv5 helmet detection: **93.7% AP** vs. baseline 90.9% AP (`config.yaml` / `GET /api/v1/analytics/benchmarks`).
- **Hazard classifier (`models/hazard_metrics.json`, measured against synthetic labels, `n_train=4500`, `n_test=1500`)**:
  - RandomForest: **Precision 0.9971**, **Recall 0.9985**, **F1 0.9978**, **False Alarm Rate 0.0025**.
  - Rule baseline: **Precision 1.0000**, **Recall 0.4642**, **F1 0.6341**, **False Alarm Rate 0.0000**.
- **Measured runtime latencies (local CPU run during QA)**:
  - Risk scoring (`n=75` ticks in live browser session): **p50 = 38.29 ms**, **p95 = 40.21 ms**.
  - Alert insertion (`smoke_e2e` / live session): **67.55 ms** (`smoke_e2e`), **p50 = 186.55 ms** (`n=2` in live session).
  - Vision inference (`baskarmother/yolov8-ppe-construction`, CPU, synthetic image): **1700.46 ms** (`scripts/smoke_vision.py`), **1913.08 ms** (live `POST /api/v1/vision/scan`).
- **Vision model card (`baskarmother/yolov8-ppe-construction`)**: **Not reported by the model card** (`reported_metrics: null`).

## Troubleshooting

- **Port 8000 or 5173 already in use**: Stop the lingering `uvicorn` or `vite` process, or pass `--port <free_port>` (updating `VITE_API_BASE` in the frontend if changing the backend port).
- **Vision model download failed / 503 `model_unavailable`**: Verify internet access to `huggingface.co` and run `make warmup-vision` (`.venv\Scripts\python -m backend.vision.warmup`). Cached weights are stored under `models/`.
- **WebGL unavailable in browser**: Enable hardware/software WebGL in browser settings; the Twin shows a non-crashing WebGL fallback message while all REST/WebSocket/Analytics/Vision features continue working.
- **`opencv-python` vs `opencv-python-headless` conflict**: If `ultralytics` installs `opencv-python` and breaks `cv2`, run `.venv\Scripts\pip uninstall -y opencv-python` followed by `.venv\Scripts\pip install --force-reinstall --no-deps opencv-python-headless`.

## Final QA checklist

- [x] `make test` / `pytest -q` passes (55 backend tests)
- [x] `make lint` / `ruff check .` passes (0 errors)
- [x] `cd frontend && npx tsc --noEmit && npm run build && npm test` passes (15 test files, 27 tests)
- [x] `make smoke-e2e` passes against a live server
- [x] `scripts/smoke_vision.py --image data/samples/sample_vision_test.jpg` passes (`3/3` persons, `2/2` violations)
- [ ] Manual real-photo evaluation (`verified: true` entries in `data/samples/labels.yaml`)
- [ ] Manual responsive browser QA across `1920x1080`, `1440x900`, `1280x720`, `1024x768`, `768x1024`, `390x844`

## Limitations

- All wearable and environmental data is simulated; sensor drift, connectivity loss and comfort issues from the problem statement are discussed but not tested.
- The two-stage vision pipeline (`Ultralytics/YOLOv8` `yolov8s.pt` + `leeyunjai/yolo11-ppe` `ppe-11s.pt`) uses pre-trained public weights; it can fail under dust, glare, night, occlusion and unusual camera angles. The HSV hi-vis vest heuristic (`color_heuristic`) can miss non-hi-vis vests or trigger on bright yellow/orange backgrounds under unusual lighting, and inferred/heuristic results carry lower confidence (`inferred_confidence_factor: 0.65`) while `"unknown"` is shown when uncertain.
- Zone drawn in an image uses the feet point of each person box on a flat 2D image, with no depth reasoning.
- Hazard-classifier metrics are measured against synthetic labels.

## Licences

- **Ultralytics (YOLOv8)**: AGPL-3.0 (used here for academic demonstration).
- **Pre-trained model weights**: Subject to their respective Hugging Face repository licences (`baskarmother/yolov8-ppe-construction` is MIT-licensed; fallback candidates carry AGPL-3.0 / CC-BY-4.0 / Apache-2.0 as stated on their model cards).
- **Three.js / React Three Fiber / Drei**: MIT.

## Twin controls

- **Select & Walk**: Click a worker avatar or its badge to select it (cyan ring), then click any ground point inside the site fence to walk there (`mode: "walk"`). Press `Escape` or click empty ground with no worker selected to deselect.
- **Drag to Teleport**: Press and drag a worker avatar across the ground to move it immediately (`mode: "teleport"`, throttled to ~10 updates/s). OrbitControls pause automatically while dragging.
- **Camera**: Drag to orbit (polar angle constrained above ground), right-drag or two-finger drag to pan (clamped to site bounds), scroll to zoom (zoom limits enforced).

## Scanner usage

- **Upload**: Click **Upload photo**, drag-and-drop an image (`image/jpeg`, `image/png`, `image/webp` up to `10 MB`), or paste from the clipboard.
- **Draw danger zones**: In **Draw zone** mode, click vertices on the image. Click the first vertex, double-click, or click **Close zone** to finish (`>= 3` points). Press `Backspace` / **Undo** to remove the last vertex or `Esc` / **Cancel** to discard the draft. Rename or delete completed zones in the list below the canvas.
- **Scan & Export**: Click **Warm up model** (optional) to pre-load `baskarmother/yolov8-ppe-construction`, adjust the **Confidence** slider, optionally check **Log violations to incident log**, and click **Run scan**. Toggle **Persons**, **PPE**, **Violations**, and **Zones** overlays, hover or click persons in the results table, and click **Export annotated image** to download a native-resolution PNG.

## Deviations

- None (the earlier `gas_leak` `MODERATE (51)` deviation was resolved in Increment 12 by adding `heart_rate_bpm: 156` to `gas_leak` in `config.yaml`, yielding `63 (HIGH)`; `heat_wave` yields `65 (HIGH)`, `crane_breach` `36 (MODERATE)`, `worker_fall` `90 (CRITICAL)`, `sos_press` `95 (CRITICAL)`).

## Vision diagnostics

Diagnostic comparison on `data/samples/sample_vision_test.jpg` (3 workers: 2 with hardhats + 1 without; 2 with hi-vis vests + 1 without) using `python -m scripts.vision_debug --image data/samples/sample_vision_test.jpg --conf 0.05 --imgsz 640,960,1280`:

| Model | `imgsz` | Person / Worker (max conf) | Helmet / Hardhat | No-Helmet | Vest | No-Vest |
|---|---|---|---|---|---|---|
| `baskarmother/yolov8-ppe-construction` (current) | 640 | **0** (`--`) | 2 (`0.72`, `0.65`) | 1 (`0.30`) | **0** (`--`) | **0** (`--`) |
| `baskarmother/yolov8-ppe-construction` (current) | 960 / 1280 | **0** (`--`) | 2 (`0.93` / `0.94`) | 1 (`0.66` / `0.86`) | **0** (`--`) | **0** (`--`) |
| `ayushgupta7777/safetyvision-yolov8` | 640 / 1280 | **0** / 1 (`0.05`) | 2 (`0.49` / `0.60`) | 1 (`0.49` / `0.21`) | 2 (`0.53` / `0.60`) | 1 (`0.48` / `0.30`) |
| `mancalazure/construction-ppe-safety` | 640 | 8 (top 3: `0.83, 0.82, 0.80`) | 2 (`0.88, 0.87`) | 1 (`0.68`) | 2 (`0.96, 0.95`) | 1 (`0.88`) |
| `Hansung-Cho/yolov8-ppe-detection` (MIT) | 640 / 960 | 5 / 7 (top 3: `0.90, 0.81, 0.79`) | 2 (`0.89, 0.82`) | 1 (`0.24` / `0.83`) | 2 (`0.89, 0.87`) | 1 (`0.82` / `0.92`) |
| `melihuzunoglu/ppe-detection` (`human`) | 640 | **3** (`0.97, 0.97, 0.95`) | 2 (`0.90, 0.83`) | 1 (`0.71`) | 2 (`0.96, 0.94`) | *(no class)* |
| `leeyunjai/yolo11-ppe` (`ppe-11s.pt`) | 640 | **3** (`0.89, 0.86, 0.86`) | 2 (`0.79, 0.76`) | 1 (`0.52`) | 2 (`0.86, 0.85`) | 1 (`0.72`) |
| `Ultralytics/YOLOv8` `yolov8s.pt` (COCO ref) | 640 | **3** (`0.92, 0.91, 0.91`) | *(COCO)* | *(COCO)* | *(COCO)* | *(COCO)* |
| `Ultralytics/YOLOv8` `yolov8m.pt` (COCO ref) | 640 | **3** (`0.94, 0.94, 0.92`) | *(COCO)* | *(COCO)* | *(COCO)* | *(COCO)* |

**Root cause conclusion**:
1. **The current model (`baskarmother/yolov8-ppe-construction`) fails to detect `person` and `safety vest` on this image** even at `conf=0.05` and `imgsz=1280` (0 person boxes, 0 vest boxes), whereas COCO `yolov8s.pt`/`yolov8m.pt` detect all 3 persons at `0.91–0.95`. Because `persons` is 0, `association.py` has no person boxes to attach the detected hardhats to, so `persons` and `violations` return empty.
2. **Threshold & image-size effects**: For `no-hardhat`, raising `imgsz` from `640` to `960` boosted confidence significantly in `baskarmother` (`0.30` -> `0.66`) and `Hansung-Cho` (`0.24` -> `0.83`).
3. **Best PPE alternatives measured**: `leeyunjai/yolo11-ppe` (`ppe-11s.pt`, 3/3 persons + all PPE + all violations cleanly at `conf>=0.52` at `imgsz=640`), `melihuzunoglu/ppe-detection` (3/3 `human` at `0.95–0.97`, requires `human` alias), and `Hansung-Cho/yolov8-ppe-detection` (MIT-licensed, strong at `imgsz=960` or paired with COCO `person`).

Rerun diagnostics:
```bash
.venv\Scripts\python -m scripts.vision_debug --image data/samples/sample_vision_test.jpg --models config --conf 0.05 --imgsz 640,960,1280
.venv\Scripts\python -m scripts.vision_eval
```

### Before vs After Pipeline Upgrade (Increment 11, measured on `sample_vision_test.jpg`)

*(Note: `models/vision_eval.json` reports `verified_images: 0` until you verify `data/samples/labels.yaml` entries; the table below compares `scripts/smoke_vision.py --image data/samples/sample_vision_test.jpg` before and after Increment 11.)*

| Metric (ground truth on `sample_vision_test.jpg`) | Before (Increment 6–10: `baskarmother`, `conf=0.35`) | After (Increment 11: `yolov8s` + `leeyunjai/yolo11-ppe`, `class_conf=0.25`) |
|---|---|---|
| Persons detected (true: 3) | **0** | **3** (`0.92, 0.91, 0.91`) |
| Helmets worn (true: 2) | 0 associated (2 unattached boxes) | **2** (`detected`) |
| Helmets missing (true: 1) | **0** | **1** (`violation_class`) |
| Vests worn (true: 2) | **0** | **2** (`detected`) |
| Vests missing (true: 1) | **0** | **1** (`violation_class`) |
| Scene violations / score | 0 violations / `0 (LOW)` | **2 violations / `29 (LOW)`** |
| Total inference time | `1518.56 ms` | `1705.48 ms` |

**Still weak / pending**: Multi-image count-proxy evaluation across diverse real construction photos (`verified_images: 0` in `models/vision_eval.json`), small/distant workers on CPU (`second_pass` at `imgsz=960` adds latency), and lighting/glare edge cases for the HSV hi-vis heuristic.

## UI design system

- **Tokens** (`frontend/src/index.css`, `frontend/tailwind.config.js`): CSS variables for dark control-room surfaces (`--surface-0`, `--surface-1`, `--surface-2`), borders (`--border-subtle`, `--border-strong`), text (`--text-primary`, `--text-secondary`, `--text-muted`), cyan accent (`--accent`, `--accent-strong`), and WCAG AA level colours (`LOW`, `MODERATE`, `HIGH`, `CRITICAL`). Respects `prefers-reduced-motion`, enforces `:focus-visible` rings, and uses `min-height: 40px` touch targets on coarse pointers.
- **Primitives** (`frontend/src/ui/`): `Panel`, `PanelHeader`, `CollapsiblePanel`, `Button`, `Badge`, `Stat`, `Field`, `Slider`, `Toggle`, `EmptyState`, `Skeleton`.
- **Breakpoints** (`frontend/src/lib/breakpoints.ts`): `desktop` (`>= 1280px`), `laptop` (`1024–1279px`), `tablet` (`640–1023px`), `mobile` (`< 640px`).

## Progress log

- **Increment 1 (2026-11-29) — Done**: Scaffold, `config.yaml`, `backend/common` (`config.py`, `paths.py`, `constants.py`), `backend/api/errors.py`, `backend/main.py` (`/api/v1/health`), `requirements-core.txt`, `requirements.txt`, `pytest.ini`, `Makefile`, `tests/test_config.py`, `tests/test_health.py`, `frontend/` shell (`App.tsx`, `tabs.ts`, `api/client.ts`, `api/types.ts`, `tabs.test.ts`, `api/client.test.ts`), `.gitignore`, `README.md`.
- **Increment 2 (2026-11-29) — Done**: Core engine (`backend/core/models.py`, `backend/core/geometry.py`, `backend/core/risk.py`, `backend/core/simulator.py`), ML hazard classifier (`backend/ml/features.py`, `backend/ml/synthetic.py`, `backend/ml/train.py`, `backend/ml/predictor.py`), wired `make train-ml` and generated git-ignored `models/hazard_rf.joblib` & `models/hazard_metrics.json` (run `make train-ml` or `.venv\Scripts\python -m backend.ml.train` after checkout), tests (`tests/test_geometry.py`, `tests/test_risk.py`, `tests/test_ml.py`, `tests/test_simulator.py`).
- **Increment 3 (2026-11-29) — Done**: SQLite persistence (`backend/db/database.py`, `backend/db/incidents.py`), async `MessageBus` (`backend/core/bus.py`), `AlertEngine` (`backend/core/alerts.py`), `SiteRuntime` (`backend/runtime.py`), lifespan & routes (`backend/main.py`, `backend/api/config_public.py`, `site.py`, `workers.py`, `scenarios.py`, `incidents.py`, `stream.py`), `scripts/smoke_api.py` & `make smoke-api`, tests (`tests/test_db.py`, `tests/test_bus.py`, `tests/test_alerts.py`, `tests/test_api_config.py`, `tests/test_api_twin.py`, `tests/test_api_incidents.py`, `tests/test_api_stream.py`).
- **Increment 4 (2026-11-29) — Done**: 3D Digital Twin frontend (`frontend/src/api/types.ts`, `client.ts`, `stream.ts`), helpers & tests (`frontend/src/lib/levels.ts`, `levels.test.ts`, `interpolate.ts`, `interpolate.test.ts`), 3D scene (`frontend/src/twin/SiteScene.tsx`, `Ground.tsx`, `Building.tsx`, `Crane.tsx`, `Scaffolding.tsx`, `Props.tsx`, `DangerZone.tsx`, `WorkerAvatar.tsx`, `RiskBadge.tsx`), `frontend/src/views/TwinView.tsx`, `frontend/src/App.tsx`, `frontend/src/index.css`. Added Twin controls section.
- **Increment 5 (2026-11-29) — Done**: Twin controls & telemetry HUD (`frontend/src/api/types.ts`, `client.ts`, `stream.ts`), helpers & tests (`frontend/src/lib/debounce.ts`, `debounce.test.ts`, `mqtt.ts`, `mqtt.test.ts`, `incidents.ts`, `incidents.test.ts`, `meter.ts`, `meter.test.ts`, `buzzer.ts`, `buzzer.test.ts`), panels (`frontend/src/panels/EnvironmentPanel.tsx`, `ScenarioBar.tsx`, `WorkerPanel.tsx`, `MqttConsole.tsx`, `IncidentFeed.tsx`, `AlertBanner.tsx`, `Hud.tsx`), responsive 3-column layout in `frontend/src/views/TwinView.tsx`.
- **Increment 6 (2026-11-29) — Done**: AI vision backend (`requirements-vision.txt`, `requirements.txt`, `backend/vision/models.py`, `model_store.py`, `detector.py`, `association.py`, `scoring.py`, `service.py`, `warmup.py`, `backend/api/vision.py`, `backend/runtime.py`, `backend/main.py`, `scripts/smoke_vision.py`, `Makefile` `warmup-vision`, tests `tests/test_vision_unit.py`, `tests/test_vision_api.py`). Selected `baskarmother/yolov8-ppe-construction` (`best.pt`, MIT-licensed, `ultralytics` AGPL-3.0) first in `config.vision.model_candidates` because it loads cleanly in YOLOv8 and includes `person`, `hardhat`, `no-hardhat`, `safety vest`, and `no-safety vest` (`ppe_capable: true`); no mAP/precision/recall figures are stated in its model card so `reported_metrics` remains `null`. Warm up via `make warmup-vision` or `POST /api/v1/vision/warmup`.
- **Increment 7 (2026-11-29) — Done**: AI Vision Scanner UI (`frontend/src/api/types.ts`, `client.ts`, `frontend/src/scanner/geometry.ts`, `geometry.test.ts`, `zoneReducer.ts`, `zoneReducer.test.ts`, `overlays.ts`, `overlays.test.ts`, `ZoneCanvas.tsx`, `ResultsPanel.tsx`, `frontend/src/views/ScannerView.tsx`, `frontend/src/App.tsx`). Added Scanner usage section.
- **Increment 8 (2026-11-29) — Done (Project Complete)**: Analytics & Architecture (`backend/core/analytics.py`, `backend/api/analytics.py`, `backend/core/simulator.py`, `backend/db/incidents.py`, `backend/main.py`, `tests/test_api_analytics.py`), frontend (`frontend/src/api/types.ts`, `client.ts`, `frontend/src/analytics/ArchitectureDiagram.tsx`, `BenchmarkPanel.tsx`, `charts/RiskTimeline.tsx`, `charts/BarList.tsx`, `charts/SegmentBar.tsx`, `charts/WorkerStatsTable.tsx`, `frontend/src/views/AnalyticsView.tsx`, `frontend/src/App.tsx`), `scripts/smoke_e2e.py`, `Makefile` (`smoke-e2e`), `docs/DEMO_SCRIPT.md`, `docs/screenshots/` (`twin.png`, `scanner.png`, `analytics.png`), and final `README.md` documentation.
- **Increment 9 (2026-12-02) — Done**: Responsive frontend & UI design system (`frontend/tailwind.config.js`, `frontend/src/index.css`, `frontend/src/ui/*`, `frontend/src/lib/breakpoints.ts`, `breakpoints.test.ts`, `frontend/src/lib/sceneLayout.ts`, `sceneLayout.test.ts`, `frontend/src/App.tsx`, `frontend/src/views/TwinView.tsx`, `ScannerView.tsx`, `AnalyticsView.tsx`, `frontend/src/twin/SiteScene.tsx`, `DangerZone.tsx`, `WorkerAvatar.tsx`, `frontend/src/panels/*`, `frontend/src/scanner/ZoneCanvas.tsx`, `ResultsPanel.tsx`, `frontend/src/analytics/ArchitectureDiagram.tsx`, `BenchmarkPanel.tsx`, `charts/*`). Added **UI design system** section. Responsive visual QA screenshots in `docs/screenshots/responsive/` are pending manual browser check (`1920x1080`, `1440x900`, `1280x720`, `1024x768`, `768x1024`, `390x844`).
- **Increment 10 (2026-12-02) — Done**: Vision failure diagnostics & model comparison (`data/samples/.gitkeep`, `data/samples/README.md`, `data/samples/labels.yaml`, `config.yaml` `vision.eval`, `.gitignore`, `backend/vision/eval_utils.py`, `scripts/vision_debug.py`, `scripts/vision_eval.py`, `tests/test_vision_eval.py`, `README.md` **Vision diagnostics**). Production vision pipeline unchanged.
- **Increment 11 (2026-12-02) — Done**: Two-stage vision pipeline (`config.yaml` `vision.pipeline`, `hivis`, `head_check`, `backend/common/constants.py`, `docs/API_CONTRACT.md`, `docs/PRD.md`, `backend/vision/models.py`, `model_store.py`, `detector.py`, `fusion.py`, `hivis.py`, `association.py`, `scoring.py`, `service.py`, `backend/core/analytics.py`, `tests/test_vision_v2.py`, frontend `types.ts`, `ScannerView.tsx`, `ResultsPanel.tsx`, `overlays.ts`, `BenchmarkPanel.tsx`). Verified `3/3` persons and `2/2` violations on `sample_vision_test.jpg`; multi-image `vision_eval.json` remains `verified_images: 0` until user photos are verified.
- **Increment 12 (2026-12-02) — Done (Follow-up Increments Complete)**: Tuned `config.yaml` scenarios (`gas_leak` -> `63 HIGH`, `heat_wave` -> `65 HIGH`, `crane_breach` -> `36 MODERATE`, `worker_fall` -> `90 CRITICAL`, `sos_press` -> `95 CRITICAL`), updated `tests/test_simulator.py`, refreshed `docs/DEMO_SCRIPT.md` and `README.md`, and ran full regression (`55` backend tests, `ruff`, `tsc --noEmit`, `vite build`, `27` frontend tests, `smoke_e2e`, `smoke_vision`).
