from typing import Any

from fastapi import APIRouter, Request


def _to_xz(point: list[float] | tuple[float, float]) -> dict[str, float]:
    return {"x": float(point[0]), "z": float(point[1])}


def build_public_config(config: dict[str, Any]) -> dict[str, Any]:
    scene_raw = config["site"]["scene"]
    scene_public = {
        "building": {
            **scene_raw["building"],
            "center": _to_xz(scene_raw["building"]["center"]),
        },
        "crane": {
            **scene_raw["crane"],
            "base": _to_xz(scene_raw["crane"]["base"]),
        },
        "scaffolding": {
            **scene_raw["scaffolding"],
            "center": _to_xz(scene_raw["scaffolding"]["center"]),
        },
        "material_stacks": [
            {
                **stack,
                "center": _to_xz(stack["center"]),
            }
            for stack in scene_raw["material_stacks"]
        ],
        "light_poles": [_to_xz(p) for p in scene_raw["light_poles"]],
    }

    return {
        "app": {
            "name": config["app"]["name"],
            "version": config["app"]["version"],
        },
        "simulation": {
            "site_id": config["simulation"]["site_id"],
            "tick_hz": config["simulation"]["tick_hz"],
            "history_ticks": config["simulation"]["history_ticks"],
            "mqtt_log_size": config["simulation"]["mqtt_log_size"],
        },
        "sensor_ranges": config["sensor_ranges"],
        "environment_defaults": config["environment_defaults"],
        "site": {
            "bounds": config["site"]["bounds"],
            "zones": [
                {
                    "id": z["id"],
                    "name": z["name"],
                    "type": z["type"],
                    "center": _to_xz(z["center"]),
                    "radius": z["radius"],
                    "color": z["color"],
                }
                for z in config["site"]["zones"]
            ],
            "workers": [
                {
                    "id": w["id"],
                    "name": w["name"],
                    "color": w["color"],
                }
                for w in config["site"]["workers"]
            ],
            "scene": scene_public,
        },
        "risk": {
            "weights": config["risk"]["weights"],
            "thresholds": config["risk"]["thresholds"],
            "levels": config["risk"]["levels"],
        },
        "alerts": {
            "log_levels": config["alerts"]["log_levels"],
        },
        "scenarios": [
            {
                "name": s["name"],
                "label": s["label"],
                "description": s["description"],
            }
            for s in config["scenarios"]
        ],
        "vision": {
            "conf_default": config["vision"]["conf_default"],
            "conf_range": config["vision"]["conf_range"],
            "max_upload_mb": config["api"]["max_upload_mb"],
            "allowed_types": config["vision"]["allowed_types"],
            "max_zones": config["vision"]["max_zones"],
            "max_points_per_zone": config["vision"]["max_points_per_zone"],
            "video": {
                "max_upload_mb": config["video"]["max_upload_mb"],
                "max_duration_s": config["video"]["max_duration_s"],
                "allowed_types": config["video"]["allowed_types"],
                "sample_fps": config["video"]["sample_fps"],
                "sample_fps_range": config["video"]["sample_fps_range"],
                "max_sampled_frames": config["video"]["max_sampled_frames"],
            },
        },
        "mobile": {
            key: value
            for key, value in config["mobile"].items()
            if key not in ("pin", "token_ttl_s")
        },
    }


router = APIRouter()


@router.get("/config/public")
async def get_public_config(request: Request) -> dict[str, Any]:
    return build_public_config(request.app.state.runtime.config)
