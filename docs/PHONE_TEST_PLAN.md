# Real Phone Test Plan (Android & iPhone)

Use this checklist when testing `/worker.html` on physical Android (Chrome) and iPhone (Safari) devices over LAN HTTPS.

## Pre-flight
1. Start the backend without reload: `make api-demo`
2. Start the HTTPS phone dev server: `cd frontend && npm run dev:phone`
3. Print the LAN URL: `make phone`

## Checklist

| # | Check | Android (Chrome) | iPhone (Safari) | Expected Result | If It Fails |
|---|---|---|---|---|---|
| 1 | HTTPS certificate | Accept "Your connection is not private" → Proceed | Tap "Show Details" → "visit this website" | `/worker.html` loads | Check Windows Firewall (`netsh` in `make phone`) or use phone hotspot |
| 2 | Pairing | Select Worker `#042`, enter PIN `1234` | Same | Home screen opens, status `live` | Check `GET /api/v1/health` and `VITE_PROXY_TARGET` |
| 3 | Install to Home Screen | Menu → "Add to Home screen" | Share → "Add to Home Screen" | Launches standalone | Ensure HTTPS origin is active |
| 4 | Sensor permission | Automatic on HTTPS | Tap **Enable sensors** → Allow | "Fall detection active" chip | Verify `window.isSecureContext === true` |
| 5 | Motion shake test | Shake phone for 2s | Same | `motion_state` updates to `walking` | Check `DeviceMotionEvent` in Safari settings |
| 6 | Fall test (drop onto bed) | Drop phone onto soft bed/pillow | Same | Countdown "Are you OK?" + alarm + vibration | Note: phone drop is a known false positive for the algorithm; tap "I'm OK" |
| 7 | Audio & vibration | Tap Pair (unlocks audio), trigger alert | Same (iOS has no `navigator.vibrate`) | Alarm tone plays; Android vibrates | Ensure sound is not muted |
| 8 | Camera PPE check | Home → **Scan with camera** | Same | Returns helmet/vest status + evidence | Check backend vision model (`make warmup-vision`) |
| 9 | Airplane mode queue | Enable Airplane mode, submit Hazard Report, disable | Same | Queued count increments, flushes on reconnect | Check `localStorage` not blocked |
| 10 | Battery warning | Test when battery ≤ `low_pct` (or via telemetry) | Same (iOS lacks Battery API → shows `n/a`) | Low battery warning on Home | Expected on iOS Safari |
