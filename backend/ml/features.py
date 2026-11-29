from backend.core.models import Sensors

FEATURE_NAMES = (
    "gas_ppm",
    "heat_c",
    "noise_db",
    "heart_rate_bpm",
    "in_zone",
    "helmet_on",
    "vest_on",
    "fall",
    "sos",
)


def to_vector(effective_sensors: Sensors, in_zone: bool) -> list[float]:
    return [
        float(effective_sensors.gas_ppm),
        float(effective_sensors.heat_c),
        float(effective_sensors.noise_db),
        float(effective_sensors.heart_rate_bpm),
        1.0 if in_zone else 0.0,
        1.0 if effective_sensors.helmet_on else 0.0,
        1.0 if effective_sensors.vest_on else 0.0,
        1.0 if effective_sensors.fall_detected else 0.0,
        1.0 if effective_sensors.sos_pressed else 0.0,
    ]
