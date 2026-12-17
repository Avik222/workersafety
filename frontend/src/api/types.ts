export type VisionModelState =
  | "not_loaded"
  | "loading"
  | "loaded"
  | "fallback"
  | "unavailable";
export type PpeStatus = "worn" | "missing" | "unknown";
export type PpeEvidence =
  | "detected"
  | "violation_class"
  | "color_heuristic"
  | "inferred_absence"
  | "none";
export type DetectionRole =
  | "person"
  | "helmet"
  | "no_helmet"
  | "vest"
  | "no_vest"
  | "other";
export type ViolationType = "no_helmet" | "no_vest" | "in_danger_zone";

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
  phone?: PhoneInfo | null;
}

export interface LanAdapter {
  name: string;
  ip: string;
  url: string;
}

export interface PairingInfo {
  urls: string[];
  tunnel_url?: string | null;
  lan_adapters?: LanAdapter[];
  selected_url: string;
  pair_token: string;
  manual_code: string;
  expires_in_s: number;
  step: "waiting" | "phone_opened" | "worker_chosen" | "connected";
  step_worker_id?: string | null;
  firewall_command: string;
  pin_required: boolean;
  qr_svg: string;
}

export interface MobileSessionInfo extends PhoneInfo {
  worker_id: string;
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
    video: {
      max_upload_mb: number;
      max_duration_s: number;
      allowed_types: string[];
      sample_fps: number;
      sample_fps_range: { min: number; max: number; step: number };
      max_sampled_frames: number;
    };
  };
  mobile: {
    enabled: boolean;
    telemetry_interval_s: number;
    stale_after_s: number;
    max_events_per_min: number;
    battery: { low_pct: number; critical_pct: number };
    fall: {
      free_fall_g: number;
      impact_g: number;
      free_fall_min_ms: number;
      impact_window_ms: number;
      stillness_ms: number;
      stillness_max_g_dev: number;
      confirm_countdown_s: number;
    };
    sos: { hold_ms: number; cancel_window_s: number };
    alerts: {
      vibration_patterns: Record<string, number[]>;
      require_ack_levels: RiskLevel[];
    };
    hazard_types: { id: string; label: string }[];
    ppe_check: {
      use_vision_scan: boolean;
      require_helmet: boolean;
      require_vest: boolean;
      max_age_s: number;
    };
    offline_queue: { max_items: number };
    motion_simulator_enabled: boolean;
    broadcast_templates: {
      label: string;
      message: string;
      severity: RiskLevel;
      requires_ack: boolean;
    }[];
  };
}

export interface StageModelStatus {
  repo_id: string | null;
  filename: string | null;
  state: VisionModelState;
}

export interface VisionStatus {
  state: VisionModelState;
  repo_id: string | null;
  filename: string | null;
  is_fallback: boolean;
  ppe_capable: boolean;
  classes: Record<string, string>;
  message: string | null;
  pipeline?: {
    person_detector: StageModelStatus;
    ppe_detector: StageModelStatus;
  };
}

export interface DrawnZone {
  id: string;
  name: string;
  points: Array<[number, number]>;
}

export interface ScanDetection {
  id: number;
  role: DetectionRole;
  label: string;
  confidence: number;
  bbox: [number, number, number, number];
  person_id: number | null;
}

export interface ScannedPerson {
  id: number;
  bbox: [number, number, number, number];
  confidence: number;
  helmet: PpeStatus;
  helmet_evidence?: PpeEvidence;
  vest: PpeStatus;
  vest_evidence?: PpeEvidence;
  zone_ids: string[];
  risk: ZoneRisk;
}

export interface ScanZoneResult {
  id: string;
  name: string;
  person_ids: number[];
  risk: ZoneRisk;
}

export interface Violation {
  person_id: number;
  type: ViolationType;
  zone_id?: string;
  evidence?: PpeEvidence;
  confidence: number;
}

export interface ScanResult {
  image: { width: number; height: number };
  model: { repo_id: string | null; is_fallback: boolean; ppe_capable: boolean };
  conf: number;
  inference_ms: number;
  timings?: { person_ms: number; ppe_ms: number; post_ms: number };
  detections: ScanDetection[];
  persons: ScannedPerson[];
  zones: ScanZoneResult[];
  violations: Violation[];
  scene: {
    score: number;
    level: RiskLevel;
    person_count: number;
    violation_count: number;
  };
  logged_incidents: number;
}

export interface AnalyticsHistoryPoint {
  tick: number;
  ts: string;
  site_peak: number;
  shift_score: number;
  zones: Record<string, number>;
}

export interface WorkerStat {
  worker_id: string;
  name: string;
  peak_score: number;
  mean_score: number;
  incidents: number;
}

export interface AnalyticsSummary {
  generated_at: string;
  totals: { incidents: number; unacknowledged: number };
  by_type: Record<string, number>;
  by_severity: Record<string, number>;
  by_source: Record<string, number>;
  history: AnalyticsHistoryPoint[];
  worker_stats: WorkerStat[];
}

export interface LiteratureBenchmark {
  ref: string;
  name: string;
  metric: string;
  value: number;
  unit: string;
  note: string;
}

export interface RuleBaselineMetrics {
  precision: number;
  recall: number;
  f1: number;
  false_alarm_rate: number;
}

export interface HazardModelMetrics {
  available: boolean;
  trained_on: string | null;
  n_train: number | null;
  n_test: number | null;
  precision: number | null;
  recall: number | null;
  f1: number | null;
  false_alarm_rate: number | null;
  rule_baseline: RuleBaselineMetrics | null;
  caveat: string | null;
}

export interface LatencyPercentileStats {
  n: number;
  p50: number | null;
  p95: number | null;
}

export interface Benchmarks {
  literature: LiteratureBenchmark[];
  hazard_model: HazardModelMetrics;
  runtime: {
    risk_scoring_ms: LatencyPercentileStats;
    alert_latency_ms: LatencyPercentileStats;
    vision_inference_ms: LatencyPercentileStats;
  };
  vision_model: {
    repo_id: string | null;
    state: VisionModelState;
    reported_metrics: Record<string, unknown> | null;
    source_url: string | null;
  };
  vision_eval?: {
    n_images: number;
    kind: "count_proxy";
    note: string;
    settings: Record<string, unknown>;
    metrics: Array<Record<string, unknown>>;
  } | null;
}

export interface ArchitectureLayer {
  id: string;
  title: string;
  status: "simulated" | "live";
  nodes: string[];
}

export interface ArchitectureFlow {
  from: string;
  to: string;
  label: string;
}

export interface Architecture {
  layers: ArchitectureLayer[];
  flows: ArchitectureFlow[];
  live: {
    messages_total: number;
    messages_per_sec: number;
    incidents_total: number;
  };
}

export type VideoJobState = "queued" | "running" | "done" | "failed" | "cancelled";

export type VideoEventType = "no_helmet" | "no_vest" | "in_danger_zone";

export interface PhoneInfo {
  online: boolean;
  battery_pct: number | null;
  charging: boolean | null;
  last_seen: string | null;
  motion_state: "still" | "walking" | "unknown";
  paired_at: string | null;
  device_label: string | null;
}

export interface VideoJobAccepted {
  job_id: string;
}

export interface VideoJobProgress {
  processed_frames: number;
  total_frames: number;
}

export interface VideoMetadata {
  duration_s: number;
  fps: number;
  width: number;
  height: number;
  sample_fps: number;
  sampled_frames: number;
}

export interface VideoFramePerson {
  track_id: number;
  bbox: [number, number, number, number];
  helmet: PpeStatus;
  vest: PpeStatus;
  helmet_evidence: PpeEvidence;
  vest_evidence: PpeEvidence;
  zone_ids: string[];
  risk: {
    score: number;
    level: RiskLevel;
  };
}

export interface VideoPpeBox {
  role: string;
  bbox: [number, number, number, number];
  confidence: number;
}

export interface VideoFrameResult {
  t: number;
  persons: VideoFramePerson[];
  ppe_boxes: VideoPpeBox[];
}

export interface VideoTrackSummary {
  id: number;
  first_t: number;
  last_t: number;
  frames: number;
  helmet: PpeStatus;
  vest: PpeStatus;
  helmet_evidence: PpeEvidence;
  vest_evidence: PpeEvidence;
  zone_dwell_s: Record<string, number>;
  peak_score: number;
  level: RiskLevel;
}

export interface VideoEvent {
  type: VideoEventType;
  track_id: number;
  start_t: number;
  end_t: number;
  zone_id?: string | null;
  confidence: number;
  evidence?: PpeEvidence | null;
}

export interface VideoSummary {
  unique_persons: number;
  violation_episodes: number;
  violations_by_type: Record<string, number>;
  peak_scene_score: number;
  total_zone_dwell_s: number;
  mean_scene_score: number;
}

export interface VideoTimings {
  total_s: number;
  per_frame_ms_p50: number;
}

export interface VideoResult {
  video: VideoMetadata;
  frames: VideoFrameResult[];
  tracks: VideoTrackSummary[];
  events: VideoEvent[];
  summary: VideoSummary;
  model: ScanResult["model"];
  timings: VideoTimings;
}

export interface DemoClipSummary {
  id: string;
  title: string;
  duration_s: number;
  unique_persons: number;
  violation_episodes: number;
}

export interface DemoClipData {
  id: string;
  title: string;
  zones: DrawnZone[];
  result: VideoResult;
}

export interface VideoJob {
  job_id: string;
  state: VideoJobState;
  progress: VideoJobProgress;
  error: string | null;
  result: VideoResult | null;
}
