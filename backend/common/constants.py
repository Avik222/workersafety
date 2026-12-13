RISK_LEVELS = ("LOW", "MODERATE", "HIGH", "CRITICAL")
ZONE_TYPES = ("crane_swing", "scaffold_edge", "gas_pit")
INCIDENT_TYPES = (
    "risk_level",
    "fall",
    "sos",
    "zone_breach",
    "gas_exceedance",
    "heat_exceedance",
    "noise_exceedance",
    "ppe_violation",
    "hazard_report",
)
INCIDENT_SOURCES = ("twin", "vision", "mobile")
WORKER_EVENT_TYPES = ("fall", "sos")
MOVE_MODES = ("walk", "teleport")
PPE_STATUSES = ("worn", "missing", "unknown")
PPE_EVIDENCE_TYPES = (
    "detected",
    "violation_class",
    "color_heuristic",
    "inferred_absence",
    "none",
)
COMPONENT_NAMES = ("gas", "heat", "noise", "heart_rate", "zone_breach", "ppe")
VISION_MODEL_STATES = ("not_loaded", "loading", "loaded", "fallback", "unavailable")
