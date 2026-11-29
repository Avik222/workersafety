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

TODO, Increment 8.

## Results

TODO, Increment 8.

## Limitations

- All wearable and environmental data is simulated; sensor drift, connectivity loss and comfort issues from the problem statement are discussed but not tested.
- The PPE model is pre-trained on public datasets; it can fail under dust, glare, night, occlusion and unusual camera angles. "Unknown" is shown instead of guessing when the model cannot tell.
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

## Deviations

- **`gas_leak` scenario score vs. PRD §10 / Increment 2 Step 5**: With the fixed `config.yaml` risk weights (`gas: 25`, `zone_breach: 25`, `high_min: 60`), applying `gas_leak` (`environment: {gas_ppm: 85}`, `zone_pit` `breach_severity: 1.0`, `heat_c: 34.1`) yields `score = 51` (`MODERATE`), rather than `HIGH` or `CRITICAL` (`>= 60`). `config.yaml` was not modified; `tests/test_simulator.py` verifies the exact calculated result (`51`, `MODERATE`).

## Progress log

- **Increment 1 (2026-11-29) — Done**: Scaffold, `config.yaml`, `backend/common` (`config.py`, `paths.py`, `constants.py`), `backend/api/errors.py`, `backend/main.py` (`/api/v1/health`), `requirements-core.txt`, `requirements.txt`, `pytest.ini`, `Makefile`, `tests/test_config.py`, `tests/test_health.py`, `frontend/` shell (`App.tsx`, `tabs.ts`, `api/client.ts`, `api/types.ts`, `tabs.test.ts`, `api/client.test.ts`), `.gitignore`, `README.md`.
- **Increment 2 (2026-11-29) — Done**: Core engine (`backend/core/models.py`, `backend/core/geometry.py`, `backend/core/risk.py`, `backend/core/simulator.py`), ML hazard classifier (`backend/ml/features.py`, `backend/ml/synthetic.py`, `backend/ml/train.py`, `backend/ml/predictor.py`), wired `make train-ml` and generated git-ignored `models/hazard_rf.joblib` & `models/hazard_metrics.json` (run `make train-ml` or `.venv\Scripts\python -m backend.ml.train` after checkout), tests (`tests/test_geometry.py`, `tests/test_risk.py`, `tests/test_ml.py`, `tests/test_simulator.py`).
- **Increment 3 (2026-11-29) — Done**: SQLite persistence (`backend/db/database.py`, `backend/db/incidents.py`), async `MessageBus` (`backend/core/bus.py`), `AlertEngine` (`backend/core/alerts.py`), `SiteRuntime` (`backend/runtime.py`), lifespan & routes (`backend/main.py`, `backend/api/config_public.py`, `site.py`, `workers.py`, `scenarios.py`, `incidents.py`, `stream.py`), `scripts/smoke_api.py` & `make smoke-api`, tests (`tests/test_db.py`, `tests/test_bus.py`, `tests/test_alerts.py`, `tests/test_api_config.py`, `tests/test_api_twin.py`, `tests/test_api_incidents.py`, `tests/test_api_stream.py`).
- **Increment 4 (2026-11-29) — Done**: 3D Digital Twin frontend (`frontend/src/api/types.ts`, `client.ts`, `stream.ts`), helpers & tests (`frontend/src/lib/levels.ts`, `levels.test.ts`, `interpolate.ts`, `interpolate.test.ts`), 3D scene (`frontend/src/twin/SiteScene.tsx`, `Ground.tsx`, `Building.tsx`, `Crane.tsx`, `Scaffolding.tsx`, `Props.tsx`, `DangerZone.tsx`, `WorkerAvatar.tsx`, `RiskBadge.tsx`), `frontend/src/views/TwinView.tsx`, `frontend/src/App.tsx`, `frontend/src/index.css`. Added Twin controls section.
- **Increment 5 (2026-11-29) — Done**: Twin controls & telemetry HUD (`frontend/src/api/types.ts`, `client.ts`, `stream.ts`), helpers & tests (`frontend/src/lib/debounce.ts`, `debounce.test.ts`, `mqtt.ts`, `mqtt.test.ts`, `incidents.ts`, `incidents.test.ts`, `meter.ts`, `meter.test.ts`, `buzzer.ts`, `buzzer.test.ts`), panels (`frontend/src/panels/EnvironmentPanel.tsx`, `ScenarioBar.tsx`, `WorkerPanel.tsx`, `MqttConsole.tsx`, `IncidentFeed.tsx`, `AlertBanner.tsx`, `Hud.tsx`), responsive 3-column layout in `frontend/src/views/TwinView.tsx`.
- **Increment 6 (2026-11-29) — Done**: AI vision backend (`requirements-vision.txt`, `requirements.txt`, `backend/vision/models.py`, `model_store.py`, `detector.py`, `association.py`, `scoring.py`, `service.py`, `warmup.py`, `backend/api/vision.py`, `backend/runtime.py`, `backend/main.py`, `scripts/smoke_vision.py`, `Makefile` `warmup-vision`, tests `tests/test_vision_unit.py`, `tests/test_vision_api.py`). Selected `baskarmother/yolov8-ppe-construction` (`best.pt`, MIT-licensed, `ultralytics` AGPL-3.0) first in `config.vision.model_candidates` because it loads cleanly in YOLOv8 and includes `person`, `hardhat`, `no-hardhat`, `safety vest`, and `no-safety vest` (`ppe_capable: true`); no mAP/precision/recall figures are stated in its model card so `reported_metrics` remains `null`. Warm up via `make warmup-vision` or `POST /api/v1/vision/warmup`.
- **Increment 7 — Pending**: Scanner UI (upload, zone drawing, overlays, results, export).
- **Increment 8 — Pending**: Analytics and finish (analytics endpoints and tab, architecture diagram, benchmarks, demo script, final QA).
