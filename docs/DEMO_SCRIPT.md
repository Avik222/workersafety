# 5-Minute Live Demo Script: Worker Safety & Risk Monitoring System

Target runtime: **5 minutes**. Keep both servers running before starting:
- Backend: `.venv\Scripts\python -m uvicorn backend.main:app --host 127.0.0.1 --port 8000`
- Frontend: `cd frontend && npm run dev -- --port 5173`
- Browser: `http://localhost:5173`

---

### 4b. Worker Phone App (2:00)

- **Setup (3 terminals)**: `make api-demo`, `cd frontend && npm run dev:phone`, and `make phone` (or open the **Phones** panel on the Digital Twin and click **Pair a phone** to show the QR code).
- **Pair & PPE**: Scan the QR code on the phone (or open `https://localhost:5173/worker.html` in a second browser window narrowed to phone width), pair as `Worker #042` with PIN `1234`, and run a quick PPE check.
- **Simulated Check-in**: Tap the **Gas / Excavation Pit** on the phone's mini-map; show the worker walking into the pit on the 3D Twin and the phone receiving `zone_warning`.
- **Fall & SOS**: Open **Me → Developer Simulator → Simulate fall**, let the countdown time out (or hold **SOS**), then acknowledge the incident from the supervisor **Incident Feed** and show `"Help is on the way"` on the phone.
- **Broadcast**: Send an **Evacuate** broadcast from the **Broadcasts** panel and acknowledge it on the phone.
- **Fallback**: If campus Wi-Fi blocks phone-to-laptop traffic, use a phone hotspot or demo with two browser windows side by side using the **Motion Simulator**.

## 0:00 – 0:45 | 1. Problem, Objective & Digital Twin Overview (Tab 1: Digital Twin)

- **Screen**: Default **Digital Twin** tab (`http://localhost:5173/#twin`), `All clear` baseline.
- **Say**:
  > "Construction sites suffer from delayed hazard detection when wearable, environmental, and PPE checks happen in isolation. This project is a 100% software simulation of an integrated Worker Safety & Risk Monitoring System across three views: a 3D Digital Twin, an AI Vision PPE & Danger-Zone Scanner, and live Analytics & Architecture."
- **Point out**:
  - Top header **SIMULATED** pill and **Backend Connected (v1.0.0)** chip.
  - 3D isometric site (building frame, rotating crane, scaffolding, 3 glowing danger zones, 4 workers with live badges) and the top-left **Simulated Twin HUD** (20-segment risk meter, shift score, recent site peak).

---

### 4b. Worker Phone App (2:00)

- **Setup (3 terminals)**: `make api-demo`, `cd frontend && npm run dev:phone`, and `make phone` (or open the **Phones** panel on the Digital Twin and click **Pair a phone** to show the QR code).
- **Pair & PPE**: Scan the QR code on the phone (or open `https://localhost:5173/worker.html` in a second browser window narrowed to phone width), pair as `Worker #042` with PIN `1234`, and run a quick PPE check.
- **Simulated Check-in**: Tap the **Gas / Excavation Pit** on the phone's mini-map; show the worker walking into the pit on the 3D Twin and the phone receiving `zone_warning`.
- **Fall & SOS**: Open **Me → Developer Simulator → Simulate fall**, let the countdown time out (or hold **SOS**), then acknowledge the incident from the supervisor **Incident Feed** and show `"Help is on the way"` on the phone.
- **Broadcast**: Send an **Evacuate** broadcast from the **Broadcasts** panel and acknowledge it on the phone.
- **Fallback**: If campus Wi-Fi blocks phone-to-laptop traffic, use a phone hotspot or demo with two browser windows side by side using the **Motion Simulator**.

## 0:45 – 1:30 | 2. System Architecture (Tab 3: Analytics & Architecture)

- **Click**: **Analytics & Architecture** tab in the top navigation bar.
- **Point out**:
  - The 4-stage pipeline diagram: **Capture (Sensing, SIMULATED)** → **Transmit (Edge MQTT, SIMULATED)** → **Analyse (AI/CV & Risk Scoring, LIVE)** → **Respond (Action, LIVE)**.
  - Animated data-flow dots scaled to `messages_per_sec`, and live counters beneath (`Messages`, `Rate`, `Incidents`).
- **Say**:
  > "Wearables and gas/heat/noise sensors are simulated in Python and published onto an in-process MQTT-style topic bus. The risk engine, scikit-learn hazard classifier, YOLOv8 PPE detector, SQLite incident log, and HUD are live software components."

---

### 4b. Worker Phone App (2:00)

- **Setup (3 terminals)**: `make api-demo`, `cd frontend && npm run dev:phone`, and `make phone` (or open the **Phones** panel on the Digital Twin and click **Pair a phone** to show the QR code).
- **Pair & PPE**: Scan the QR code on the phone (or open `https://localhost:5173/worker.html` in a second browser window narrowed to phone width), pair as `Worker #042` with PIN `1234`, and run a quick PPE check.
- **Simulated Check-in**: Tap the **Gas / Excavation Pit** on the phone's mini-map; show the worker walking into the pit on the 3D Twin and the phone receiving `zone_warning`.
- **Fall & SOS**: Open **Me → Developer Simulator → Simulate fall**, let the countdown time out (or hold **SOS**), then acknowledge the incident from the supervisor **Incident Feed** and show `"Help is on the way"` on the phone.
- **Broadcast**: Send an **Evacuate** broadcast from the **Broadcasts** panel and acknowledge it on the phone.
- **Fallback**: If campus Wi-Fi blocks phone-to-laptop traffic, use a phone hotspot or demo with two browser windows side by side using the **Motion Simulator**.

## 1:30 – 2:30 | 3. Digital Twin: Zone Breach, Gas Leak, Alert Banner & MQTT (Tab 1)

- **Click**: **Digital Twin** tab.
- **Action 1**: Click **Worker #042** badge, then drag Worker #042 into the purple **Gas / Excavation Pit** cylinder (or click inside it to walk).
  - Point out the immediate `zone_breach` score jump and incident row in **Incident feed**.
- **Action 2**: Click **Gas leak** in **Simulated scenarios**.
  - Point out **Site Gas** jumping to `85 ppm`, **Gas / Excavation Pit** turning red (`Risk: 70`), **Worker #042** updating to `Score: 63 (HIGH)` inside the pit, and live lines scrolling in **Simulated MQTT stream**.
- **Action 3**: Click **SOS pressed** in **Simulated scenarios** (or **Trigger SOS** in Worker Inspector).
  - Point out the **CRITICAL (95)** badge, flashing **AlertBanner** at the top, **Buzzer On / Muted** wearable alert toggle, and measured `alert_latency_ms` badge in **Incident feed**. Click **Acknowledge** on the banner.

---

### 4b. Worker Phone App (2:00)

- **Setup (3 terminals)**: `make api-demo`, `cd frontend && npm run dev:phone`, and `make phone` (or open the **Phones** panel on the Digital Twin and click **Pair a phone** to show the QR code).
- **Pair & PPE**: Scan the QR code on the phone (or open `https://localhost:5173/worker.html` in a second browser window narrowed to phone width), pair as `Worker #042` with PIN `1234`, and run a quick PPE check.
- **Simulated Check-in**: Tap the **Gas / Excavation Pit** on the phone's mini-map; show the worker walking into the pit on the 3D Twin and the phone receiving `zone_warning`.
- **Fall & SOS**: Open **Me → Developer Simulator → Simulate fall**, let the countdown time out (or hold **SOS**), then acknowledge the incident from the supervisor **Incident Feed** and show `"Help is on the way"` on the phone.
- **Broadcast**: Send an **Evacuate** broadcast from the **Broadcasts** panel and acknowledge it on the phone.
- **Fallback**: If campus Wi-Fi blocks phone-to-laptop traffic, use a phone hotspot or demo with two browser windows side by side using the **Motion Simulator**.

## 2:30 – 3:15 | 4. Crane Breach & Worker Fall Scenarios (Tab 1)

- **Action 1**: Click **Crane breach** in **Simulated scenarios**.
  - Point out Worker #027 teleported inside **Crane Swing Radius**.
- **Action 2**: Click **Worker fall** in **Simulated scenarios**.
  - Point out Worker #033 lying down at **Open Scaffolding Edge**, `FALL` pill on the badge, and `CRITICAL` floor (`90`).
- **Action 3**: Click **All clear** to reset the site cleanly.

---

### 4b. Worker Phone App (2:00)

- **Setup (3 terminals)**: `make api-demo`, `cd frontend && npm run dev:phone`, and `make phone` (or open the **Phones** panel on the Digital Twin and click **Pair a phone** to show the QR code).
- **Pair & PPE**: Scan the QR code on the phone (or open `https://localhost:5173/worker.html` in a second browser window narrowed to phone width), pair as `Worker #042` with PIN `1234`, and run a quick PPE check.
- **Simulated Check-in**: Tap the **Gas / Excavation Pit** on the phone's mini-map; show the worker walking into the pit on the 3D Twin and the phone receiving `zone_warning`.
- **Fall & SOS**: Open **Me → Developer Simulator → Simulate fall**, let the countdown time out (or hold **SOS**), then acknowledge the incident from the supervisor **Incident Feed** and show `"Help is on the way"` on the phone.
- **Broadcast**: Send an **Evacuate** broadcast from the **Broadcasts** panel and acknowledge it on the phone.
- **Fallback**: If campus Wi-Fi blocks phone-to-laptop traffic, use a phone hotspot or demo with two browser windows side by side using the **Motion Simulator**.

## 3:15 – 4:15 | 5. AI Vision PPE & Danger-Zone Scanner (Tab 2: Vision Scanner)

- **Click**: **Vision Scanner** tab (`#scanner`).
- **Action 1**: Show the **Vision Model** chip (`leeyunjai/yolo11-ppe`, click the status chip to show the two-stage popover: `Ultralytics/YOLOv8` `yolov8s.pt` person detector + `leeyunjai/yolo11-ppe` `ppe-11s.pt` PPE detector).
- **Action 2**: Upload `docs/sample_vision_test.jpg` (click **Upload photo**, drag-and-drop, or paste).
- **Action 3**: In **Draw zone** mode, click 3–4 points around a work area on the canvas and click **Close zone** (or double-click).
- **Action 4**: Check **Log violations to incident log** and click **Run scan**.
- **Point out**:
  - Colour-coded bounding boxes (solid outline for detected PPE/violations, dashed outline for HSV colour-check vests or inferred helmet absence, red zone halo).
  - **Results** column: Scene risk score, per-stage timings (`person`, `ppe`, `post`), per-person table with explicit evidence labels (`worn (detected)`, `worn (colour check)`, `missing (inferred)`, `unknown` when uncertain), plain-language violations, and **Export annotated image** button.

---

### 4b. Worker Phone App (2:00)

- **Setup (3 terminals)**: `make api-demo`, `cd frontend && npm run dev:phone`, and `make phone` (or open the **Phones** panel on the Digital Twin and click **Pair a phone** to show the QR code).
- **Pair & PPE**: Scan the QR code on the phone (or open `https://localhost:5173/worker.html` in a second browser window narrowed to phone width), pair as `Worker #042` with PIN `1234`, and run a quick PPE check.
- **Simulated Check-in**: Tap the **Gas / Excavation Pit** on the phone's mini-map; show the worker walking into the pit on the 3D Twin and the phone receiving `zone_warning`.
- **Fall & SOS**: Open **Me → Developer Simulator → Simulate fall**, let the countdown time out (or hold **SOS**), then acknowledge the incident from the supervisor **Incident Feed** and show `"Help is on the way"` on the phone.
- **Broadcast**: Send an **Evacuate** broadcast from the **Broadcasts** panel and acknowledge it on the phone.
- **Fallback**: If campus Wi-Fi blocks phone-to-laptop traffic, use a phone hotspot or demo with two browser windows side by side using the **Motion Simulator**.

## 4:15 – 5:00 | 6. Analytics, Honest Benchmarks & Limitations (Tab 3)

- **Click**: **Analytics & Architecture** tab.
- **Point out**:
  - **Risk Timeline** showing the spikes from our scenarios against shaded config risk bands.
  - **Incidents by Type** and **Incidents by Severity** charts, plus **Per-Worker Peak & Mean Risk** bars.
  - **Benchmarks & Honest Metrics**:
    - Literature table citing **[3]** (YOLOX-m, 89.84% mAP) and **[4]** (SD-YOLOv5, 93.7% AP) — explicitly noted as published on their own datasets, not measured here.
    - **Hazard Classifier vs Rule Baseline** card marked **Synthetic data** with the caveat visible (`Measured against synthetic labels, not real incidents`).
    - Measured runtime latency percentiles (`p50`, `p95`, `n`) for risk scoring, alert insertion, and vision inference.
    - **Vision Model Card Metrics**: `Not reported by the model card` for `baskarmother/yolov8-ppe-construction`.
- **Close with Limitations & Future Scope**:
  - Simulated wearables/sensors (no real sensor drift or hardware connectivity loss), 2D flat-image polygon zones without depth estimation, and future scope (hardware BLE/LoRa gateways, multi-camera 3D pose, RTSP stream ingestion).

---

### 4b. Worker Phone App (2:00)

- **Setup (3 terminals)**: `make api-demo`, `cd frontend && npm run dev:phone`, and `make phone` (or open the **Phones** panel on the Digital Twin and click **Pair a phone** to show the QR code).
- **Pair & PPE**: Scan the QR code on the phone (or open `https://localhost:5173/worker.html` in a second browser window narrowed to phone width), pair as `Worker #042` with PIN `1234`, and run a quick PPE check.
- **Simulated Check-in**: Tap the **Gas / Excavation Pit** on the phone's mini-map; show the worker walking into the pit on the 3D Twin and the phone receiving `zone_warning`.
- **Fall & SOS**: Open **Me → Developer Simulator → Simulate fall**, let the countdown time out (or hold **SOS**), then acknowledge the incident from the supervisor **Incident Feed** and show `"Help is on the way"` on the phone.
- **Broadcast**: Send an **Evacuate** broadcast from the **Broadcasts** panel and acknowledge it on the phone.
- **Fallback**: If campus Wi-Fi blocks phone-to-laptop traffic, use a phone hotspot or demo with two browser windows side by side using the **Motion Simulator**.

## Fallback Plan (If Live Demo Encounters Issues)

| Issue | Fallback Action |
|---

### 4b. Worker Phone App (2:00)

- **Setup (3 terminals)**: `make api-demo`, `cd frontend && npm run dev:phone`, and `make phone` (or open the **Phones** panel on the Digital Twin and click **Pair a phone** to show the QR code).
- **Pair & PPE**: Scan the QR code on the phone (or open `https://localhost:5173/worker.html` in a second browser window narrowed to phone width), pair as `Worker #042` with PIN `1234`, and run a quick PPE check.
- **Simulated Check-in**: Tap the **Gas / Excavation Pit** on the phone's mini-map; show the worker walking into the pit on the 3D Twin and the phone receiving `zone_warning`.
- **Fall & SOS**: Open **Me → Developer Simulator → Simulate fall**, let the countdown time out (or hold **SOS**), then acknowledge the incident from the supervisor **Incident Feed** and show `"Help is on the way"` on the phone.
- **Broadcast**: Send an **Evacuate** broadcast from the **Broadcasts** panel and acknowledge it on the phone.
- **Fallback**: If campus Wi-Fi blocks phone-to-laptop traffic, use a phone hotspot or demo with two browser windows side by side using the **Motion Simulator**.|---

### 4b. Worker Phone App (2:00)

- **Setup (3 terminals)**: `make api-demo`, `cd frontend && npm run dev:phone`, and `make phone` (or open the **Phones** panel on the Digital Twin and click **Pair a phone** to show the QR code).
- **Pair & PPE**: Scan the QR code on the phone (or open `https://localhost:5173/worker.html` in a second browser window narrowed to phone width), pair as `Worker #042` with PIN `1234`, and run a quick PPE check.
- **Simulated Check-in**: Tap the **Gas / Excavation Pit** on the phone's mini-map; show the worker walking into the pit on the 3D Twin and the phone receiving `zone_warning`.
- **Fall & SOS**: Open **Me → Developer Simulator → Simulate fall**, let the countdown time out (or hold **SOS**), then acknowledge the incident from the supervisor **Incident Feed** and show `"Help is on the way"` on the phone.
- **Broadcast**: Send an **Evacuate** broadcast from the **Broadcasts** panel and acknowledge it on the phone.
- **Fallback**: If campus Wi-Fi blocks phone-to-laptop traffic, use a phone hotspot or demo with two browser windows side by side using the **Motion Simulator**.|
| **No internet / Hugging Face download fails** | Run `POST /api/v1/vision/warmup` beforehand (`make warmup-vision`). If offline and uncached, show the `503 model_unavailable` / fallback warning in the UI and use pre-captured screenshots in `docs/screenshots/`. |
| **WebGL unavailable in browser** | The Twin displays its built-in WebGL-unavailable message; run `make smoke-e2e` in a terminal to demonstrate live backend scoring, alerts, and latency measurements, and show `docs/screenshots/twin.png`. |
| **Frontend or port conflict** | Run `make smoke-e2e` in terminal to prove all REST endpoints, SQLite incident logging, and analytics calculations work end-to-end. |
