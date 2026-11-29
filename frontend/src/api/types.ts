export type VisionModelState =
  | "not_loaded"
  | "loading"
  | "loaded"
  | "fallback"
  | "unavailable";

export type RiskLevel = "LOW" | "MODERATE" | "HIGH" | "CRITICAL";
export type ZoneType = "crane_swing" | "scaffold_edge" | "gas_pit";
export type IncidentType =
  | "risk_level"
  | "fall"
  | "sos"
  | "zone_breach"
  | "gas_exceedance"
  | "heat_exceedance"
  | "noise_exceedance"
  | "ppe_violation";
export type IncidentSource = "twin" | "vision";
export type WorkerEventType = "fall" | "sos";
export type MoveMode = "walk" | "teleport";
export type ComponentName =
  | "gas"
  | "heat"
  | "noise"
  | "heart_rate"
  | "zone_breach"
  | "ppe";

export interface Health {
  status: string;
  version: string;
  db: "ok" | "error";
  hazard_model: "loaded" | "missing";
  vision_model: VisionModelState;
}

export interface ApiErrorBody {
  code: string;
  message: string;
  details: Record<string, unknown>;
}

export interface ApiErrorEnvelope {
  error: ApiErrorBody;
}

export interface Position {
  x: number;
  z: number;
}

export interface Environment {
  gas_ppm: number;
  heat_c: number;
  noise_db: number;
}

export interface Sensors {
  heart_rate_bpm: number;
  gas_ppm: number;
  heat_c: number;
  noise_db: number;
  fall_detected: boolean;
  sos_pressed: boolean;
  helmet_on: boolean;
  vest_on: boolean;
}

export interface RiskBreakdown {
  score: number;
  level: RiskLevel;
  components: Record<ComponentName, number>;
  ml_probability: number | null;
}

export interface Worker {
  id: string;
  name: string;
  position: Position;
  target: Position | null;
  zone_id: string | null;
  sensors: Sensors;
  risk: RiskBreakdown;
  active_alerts: IncidentType[];
}

export interface ZoneRisk {
  score: number;
  level: RiskLevel;
}

export interface ZoneState {
  id: string;
  name: string;
  type: ZoneType;
  center: Position;
  radius: number;
  risk: ZoneRisk;
  occupants: string[];
  environment: Environment;
}

export interface SiteSummary {
  peak_worker_score: number;
  shift_score: number;
  level: RiskLevel;
  workers_at_risk: number;
}

export interface SiteState {
  ts: string;
  tick: number;
  scenario: string | null;
  environment: Environment;
  workers: Worker[];
  zones: ZoneState[];
  site: SiteSummary;
}

export interface MqttMessage {
  topic: string;
  qos: number;
  ts: string;
  payload: Record<string, unknown>;
}

export interface Incident {
  id: number;
  ts: string;
  type: IncidentType;
  severity: RiskLevel;
  source: IncidentSource;
  worker_id: string | null;
  zone_id: string | null;
  score: number | null;
  message: string;
  details: Record<string, unknown>;
  acknowledged: boolean;
  alert_latency_ms: number | null;
}

export interface IncidentListResponse {
  items: Incident[];
  total: number;
}

export interface DeleteIncidentsResponse {
  deleted: number;
}

export interface IncidentQueryParams {
  limit?: number;
  offset?: number;
  type?: IncidentType;
  severity?: RiskLevel;
  source?: IncidentSource;
  acknowledged?: boolean;
}

export interface SensorRange {
  min: number;
  max: number;
  step: number;
  unit: string;
}

export interface ScenarioSummary {
  name: string;
  label: string;
  description: string;
}

export interface SiteBounds {
  x_min: number;
  x_max: number;
  z_min: number;
  z_max: number;
}

export interface SceneBuildingConfig {
  center: Position;
  size: [number, number];
  floors: number;
  floor_height: number;
  columns_per_side: number;
}

export interface SceneCraneConfig {
  base: Position;
  mast_height: number;
  jib_length: number;
  counter_jib_length: number;
  rotation_speed_rad_s: number;
}

export interface SceneScaffoldingConfig {
  center: Position;
  length: number;
  levels: number;
}

export interface SceneMaterialStackConfig {
  center: Position;
  size: [number, number, number];
  kind: string;
}

export interface SceneConfig {
  building: SceneBuildingConfig;
  crane: SceneCraneConfig;
  scaffolding: SceneScaffoldingConfig;
  material_stacks: SceneMaterialStackConfig[];
  light_poles: Position[];
}

export interface PublicZoneConfig {
  id: string;
  name: string;
  type: ZoneType;
  center: Position;
  radius: number;
  color: string;
}

export interface PublicWorkerConfig {
  id: string;
  name: string;
  color: string;
}

export interface PublicConfig {
  app: { name: string; version: string };
  simulation: {
    site_id: string;
    tick_hz: number;
    history_ticks: number;
    mqtt_log_size: number;
  };
  sensor_ranges: Record<
    "gas_ppm" | "heat_c" | "noise_db" | "heart_rate_bpm",
    SensorRange
  >;
  environment_defaults: Environment;
  site: {
    bounds: SiteBounds;
    zones: PublicZoneConfig[];
    workers: PublicWorkerConfig[];
    scene: SceneConfig;
  };
  risk: {
    weights: Record<ComponentName, number>;
    thresholds: Record<string, { safe: number; critical: number }>;
    levels: {
      moderate_min: number;
      high_min: number;
      critical_min: number;
    };
  };
  alerts: { log_levels: RiskLevel[] };
  scenarios: ScenarioSummary[];
  vision: {
    conf_default: number;
    conf_range: { min: number; max: number; step: number };
    max_upload_mb: number;
    allowed_types: string[];
    max_zones: number;
    max_points_per_zone: number;
  };
}
