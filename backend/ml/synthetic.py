import random
from typing import Any

from backend.core.models import Sensors
from backend.ml.features import to_vector


def is_hazardous(
    effective_sensors: Sensors, in_zone: bool, config: dict[str, Any]
) -> int:
    if effective_sensors.fall_detected or effective_sensors.sos_pressed:
        return 1

    rules = config["ml"]["label_rules"]
    warn_fraction = float(rules["warn_fraction"])
    min_warnings = int(rules["min_warnings"])
    thresholds = config["risk"]["thresholds"]

    warnings = 0
    metric_values = {
        "gas_ppm": effective_sensors.gas_ppm,
        "heat_c": effective_sensors.heat_c,
        "noise_db": effective_sensors.noise_db,
        "heart_rate_bpm": effective_sensors.heart_rate_bpm,
    }
    for key, value in metric_values.items():
        safe = float(thresholds[key]["safe"])
        critical = float(thresholds[key]["critical"])
        cutoff = safe + warn_fraction * (critical - safe)
        if value >= cutoff:
            warnings += 1

    if in_zone:
        warnings += 1
    if not effective_sensors.helmet_on:
        warnings += 1

    return 1 if warnings >= min_warnings else 0


def generate_samples(
    n_samples: int,
    config: dict[str, Any],
    seed: int | None = None,
) -> tuple[list[list[float]], list[int], list[tuple[Sensors, bool]]]:
    rng = random.Random(config["app"]["seed"] if seed is None else seed)
    ranges = config["sensor_ranges"]
    thresholds = config["risk"]["thresholds"]
    warn_fraction = float(config["ml"]["label_rules"]["warn_fraction"])

    vectors: list[list[float]] = []
    labels: list[int] = []
    raw_samples: list[tuple[Sensors, bool]] = []

    for idx in range(n_samples):
        if idx % 2 == 0:
            gas_max = float(thresholds["gas_ppm"]["safe"]) + warn_fraction * (
                float(thresholds["gas_ppm"]["critical"])
                - float(thresholds["gas_ppm"]["safe"])
            )
            heat_max = float(thresholds["heat_c"]["safe"]) + warn_fraction * (
                float(thresholds["heat_c"]["critical"])
                - float(thresholds["heat_c"]["safe"])
            )
            noise_max = float(thresholds["noise_db"]["safe"]) + warn_fraction * (
                float(thresholds["noise_db"]["critical"])
                - float(thresholds["noise_db"]["safe"])
            )
            hr_max = float(thresholds["heart_rate_bpm"]["safe"]) + warn_fraction * (
                float(thresholds["heart_rate_bpm"]["critical"])
                - float(thresholds["heart_rate_bpm"]["safe"])
            )
            gas = rng.uniform(float(ranges["gas_ppm"]["min"]), gas_max)
            heat = rng.uniform(float(ranges["heat_c"]["min"]), heat_max)
            noise = rng.uniform(float(ranges["noise_db"]["min"]), noise_max)
            hr = round(rng.uniform(float(ranges["heart_rate_bpm"]["min"]), hr_max))
            in_zone = rng.random() < 0.15
            helmet_on = rng.random() < 0.88
            vest_on = rng.random() < 0.88
            fall = rng.random() < 0.04
            sos = rng.random() < 0.04
        else:
            gas = rng.uniform(
                float(ranges["gas_ppm"]["min"]), float(ranges["gas_ppm"]["max"])
            )
            heat = rng.uniform(
                float(ranges["heat_c"]["min"]), float(ranges["heat_c"]["max"])
            )
            noise = rng.uniform(
                float(ranges["noise_db"]["min"]), float(ranges["noise_db"]["max"])
            )
            hr = round(
                    rng.uniform(
                        float(ranges["heart_rate_bpm"]["min"]),
                        float(ranges["heart_rate_bpm"]["max"]),
                    )
                )
            in_zone = rng.random() < 0.35
            helmet_on = rng.random() < 0.75
            vest_on = rng.random() < 0.8
            fall = rng.random() < 0.08
            sos = rng.random() < 0.08

        sensors = Sensors(
            heart_rate_bpm=hr,
            gas_ppm=round(gas, 2),
            heat_c=round(heat, 2),
            noise_db=round(noise, 2),
            fall_detected=fall,
            sos_pressed=sos,
            helmet_on=helmet_on,
            vest_on=vest_on,
        )
        label = is_hazardous(sensors, in_zone, config)
        vectors.append(to_vector(sensors, in_zone))
        labels.append(label)
        raw_samples.append((sensors, in_zone))

    return vectors, labels, raw_samples
