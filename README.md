# Worker Safety & Risk Monitoring System

A software-only simulation of a construction site **3D Digital Twin**, **AI Vision PPE & Danger-Zone Scanner**, and **Risk Analytics HUD** (no physical hardware required).

## Overview

The system simulates construction site workers, environmental hazards, and wearable telemetry in real time, combining rule-based risk scoring, a scikit-learn hazard classifier, and a two-stage YOLOv8/YOLO11 computer vision pipeline for PPE and danger-zone monitoring.

### Three Views

1. **3D Digital Twin**: Interactive Three.js construction site with animated workers, danger zones (crane swing, scaffolding, gas, heat), live HUD, wearable telemetry controls, scenario triggers, Web Audio / vibration alerts, and an in-process MQTT console.
2. **AI Vision PPE & Danger-Zone Scanner**: Upload site images or use sample frames to detect workers, helmets, and hi-vis vests, draw 2D danger-zone polygons, and compute per-person and scene-level risk scores with evidence labels.
3. **Analytics & Architecture**: Live system architecture diagram, incident breakdown charts, per-worker risk statistics, and honest model/runtime benchmarks.

## Architecture

```text
Simulated Sensing (Site, Workers, Environment)
        │
        ▼
In-Process Edge MQTT Bus (backend/core/mqtt_bus.py)
        │
        ├──► Rule-Based Risk Scoring (backend/core/risk.py)
        ├──► ML Hazard Classifier (scikit-learn RandomForest, backend/ml/)
        └──► Two-Stage AI Vision Pipeline (backend/vision/)
                ├── Stage 1: Person Detection (Ultralytics YOLOv8s)
                └── Stage 2: PPE Detection (leeyunjai/yolo11-ppe + HSV vest heuristic)
        │
        ▼
FastAPI + WebSocket Stream (backend/api/) ──► SQLite Incident Log (data/incidents.db)
        │
        ▼
React + TypeScript + Three.js Frontend (frontend/src/)
```

- **Configuration-driven**: Thresholds, risk weights, zone geometry, worker roster, model IDs, and ports live in `config.yaml` and are served to the frontend via `GET /api/v1/config/public`.
- **Backend**: Python 3.11, FastAPI, Uvicorn, Pydantic v2, scikit-learn, Ultralytics, OpenCV, Hugging Face Hub, SQLite.
- **Frontend**: React 18, TypeScript, Vite 5, Tailwind CSS 3, Three.js (`@react-three/fiber`, `@react-three/drei`), Lucide icons.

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

## How to Run

Run the entire system (backend, built frontend, ngrok HTTPS tunnel, and signed-in browser) with one command:

```powershell
make run
# or directly:
powershell -ExecutionPolicy Bypass -File run.ps1
```

If `ngrok` is installed and configured (`ngrok config add-authtoken <TOKEN>`), `make run` starts an HTTPS tunnel automatically so your phone can connect over mobile data with motion sensors and notifications enabled. Otherwise it falls back to LAN mode.

### Other Useful Commands

| Target | `make` command | Plain command |
|---|---|---|
| `test` | `make test` | `.venv\Scripts\python -m pytest -q` |
| `lint` | `make lint` | `.venv\Scripts\ruff check .` |
| `fe-check` | `make fe-check` | `cd frontend && npx tsc --noEmit && npm run build && npm test` |
| `train-ml` | `make train-ml` | `.venv\Scripts\python -m backend.ml.train` |
| `warmup-vision` | `make warmup-vision` | `.venv\Scripts\python -m backend.vision.warmup` |
| `smoke-e2e` | `make smoke-e2e` | `.venv\Scripts\python -m scripts.smoke_e2e` |

## Twin Controls

- **Select & Walk**: Click a worker avatar or its badge to select it (cyan ring), then click any ground point inside the site fence to walk there. Press `Escape` or click empty ground with no worker selected to deselect.
- **Drag to Teleport**: Press and drag a worker avatar across the ground to move it immediately. OrbitControls pause automatically while dragging.
- **Camera**: Drag to orbit, right-drag or two-finger drag to pan, and scroll to zoom.

## API Quick Reference

Full endpoint, payload, enum, and WebSocket frame specifications are in [docs/API_CONTRACT.md](docs/API_CONTRACT.md):

- **System**: `GET /api/v1/health`, `GET /api/v1/config/public`
- **Digital Twin**: `GET /api/v1/site/state`, `POST /api/v1/site/reset`, `PUT /api/v1/site/environment`, `PUT /api/v1/workers/{id}/sensors`, `POST /api/v1/workers/{id}/move`, `POST /api/v1/workers/{id}/events`, `GET /api/v1/scenarios`, `POST /api/v1/scenarios/{name}/apply`
- **Vision**: `GET /api/v1/vision/status`, `POST /api/v1/vision/scan`
- **Incidents**: `GET /api/v1/incidents`, `POST /api/v1/incidents/{id}/acknowledge`, `DELETE /api/v1/incidents`
- **Analytics**: `GET /api/v1/analytics/summary`, `GET /api/v1/analytics/benchmarks`, `GET /api/v1/analytics/architecture`
- **Stream**: `WS /api/v1/ws/stream` (`hello`, `state`, `mqtt`, `incident` frames)

## Demo Script

Follow the 5-minute live walkthrough in [docs/DEMO_SCRIPT.md](docs/DEMO_SCRIPT.md).

## Results & Benchmarks

- **Literature benchmarks (external datasets)**:
  - YOLOX-m PPE detector (CHVG, 1,699 images, 8 classes): **89.84% mAP**.
  - SD-YOLOv5 helmet detection: **93.7% AP** vs. baseline 90.9% AP.
- **Hazard classifier (`models/hazard_metrics.json`, measured against synthetic labels, `n_train=4500`, `n_test=1500`)**:
  - RandomForest: **Precision 0.9971**, **Recall 0.9985**, **F1 0.9978**, **False Alarm Rate 0.0025**.
  - Rule baseline: **Precision 1.0000**, **Recall 0.4642**, **F1 0.6341**, **False Alarm Rate 0.0000**.

## Limitations

- All wearable and environmental telemetry is simulated; physical sensor drift, connectivity loss, and ergonomics are outside the software simulation scope.
- The two-stage vision pipeline (`Ultralytics/YOLOv8` `yolov8s.pt` + `leeyunjai/yolo11-ppe` `ppe-11s.pt`) uses pre-trained public weights and can degrade under dust, glare, low light, occlusion, or unusual camera angles.
- The HSV hi-vis vest heuristic (`color_heuristic`) can miss non-hi-vis vests or trigger on bright yellow/orange backgrounds under unusual lighting; uncertain detections are marked `"unknown"`.
- 2D image danger-zone checks use the bottom-center point of each person bounding box without 3D depth estimation.
- Hazard-classifier metrics are evaluated against synthetic labels.

## Troubleshooting

- **Port 8000 or 5173 already in use**: Stop the lingering `uvicorn` or `vite` process, or pass `--port <free_port>` (updating `VITE_API_BASE` in the frontend if changing the backend port).
- **Vision model download failed / 503 `model_unavailable`**: Verify internet access to `huggingface.co` and run `make warmup-vision` (`.venv\Scripts\python -m backend.vision.warmup`). Cached weights are stored under `models/`.
- **WebGL unavailable in browser**: Enable hardware/software WebGL in browser settings; the Digital Twin shows a fallback message while all REST, WebSocket, Analytics, and Vision features continue working.
- **`opencv-python` vs `opencv-python-headless` conflict**: If `ultralytics` installs `opencv-python` and breaks `cv2`, run `.venv\Scripts\pip uninstall -y opencv-python` followed by `.venv\Scripts\pip install --force-reinstall --no-deps opencv-python-headless`.

## Progress log

- **Increment 1 (Easy phone connection)**:
  - FastAPI serves built frontend (`index.html`, `worker.html`) on one port; added `run.ps1` and `make run` with Cloudflare quick tunnel (`cloudflared`) support.
  - Filtered virtual adapters (WSL, VirtualBox, VPN) in `scripts/show_phone_url.py` and added LAN adapter selection + Windows Firewall command + HTTP sensor warning.
  - Added startup supervisor key auth for API & WebSocket, single-use QR `pair_token` + 6-digit manual code + rate limiting.
  - Added "Connect phone" modal with live pairing steps, countdown, auto-close, and "Test connection" diagnostics.
  - Added phone permissions & test alert screen and missed-alert replay on WebSocket reconnect.

- **Increment 2 (Design system and new sounds)**:
  - Updated `frontend/src/index.css` with neutral graphite dark theme, warm light theme (`[data-theme="light"]`), amber accent, `2–4px` radii, thin dividers, minimal shadow, and self-hosted `IBM Plex Sans` & `IBM Plex Mono` (`tabular-nums`).
  - Added `/#styleguide` (`StyleguideView.tsx`) and `/#sounds` (`SoundsView.tsx`).
  - Downloaded 21 CC0 `.wav` sounds from Kenney (`51 UI sound effects`, OpenGameArt) into `frontend/public/sounds/` with `CREDITS.md`.
  - Added `frontend/src/lib/audioManager.ts` with preloading, tap-to-unlock, soft fade, non-overlapping playback, critical repeat-until-acknowledged, volume slider, mute, and vibration.

- **3D workers**:
  - Replaced capsule-and-sphere workers with articulated humanoid construction workers (`WorkerAvatar.tsx`) featuring smooth idle, walk, fall, and SOS arm-raise animations, facing direction of travel, separate toggleable helmet and vest meshes with per-worker colours, amber selection ring, and head risk marker.
  - Added `frontend/public/models/CREDITS.md` (Quaternius Universal Base Characters, CC0 1.0 Universal).

- **3D crane, building, and site**:
  - Enhanced `Crane.tsx` with animated trolley motion, swaying load, and pulsing warning beacon.
  - Added excavator, dump truck, and safety cones to `Props.tsx`.

- **Hazard effects**:
  - Updated `DangerZone.tsx` with live `gas_ppm` GPU particle cloud in the gas pit, `heat_c` thermal shimmer, `noise_db` expanding acoustic rings, breach-intensified decals, and `prefers-reduced-motion` support.

- **Phone app**:
  - Added English, Hindi, and Kannada translations (`frontend/src/worker/i18n.ts`), PWA manifest (`manifest.webmanifest`), and updated `worker.html` theme color to graphite dark.

- **New functions & final QA**:
  - Added incident detail panel (timeline, assignee, note, status) and shift report export (CSV + Print/PDF) in `IncidentsView.tsx`.
  - Ran full QA suite (`ruff`, `tsc --noEmit`, `vite build`, `vitest`, `pytest`).

## Licences

- **Ultralytics (YOLOv8)**: AGPL-3.0 (used here for academic demonstration).
- **Pre-trained model weights**: Subject to their respective Hugging Face repository licences.
- **Three.js / React Three Fiber / Drei**: MIT.
