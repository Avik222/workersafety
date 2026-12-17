import type {
  AnalyticsSummary,
  ApiErrorBody,
  ApiErrorEnvelope,
  Architecture,
  Benchmarks,
  DeleteIncidentsResponse,
  DemoClipData,
  DemoClipSummary,
  DrawnZone,
  Environment,
  Health,
  Incident,
  IncidentListResponse,
  IncidentQueryParams,
  MobileSessionInfo,
  MoveMode,
  PairingInfo,
  PublicConfig,
  ScanResult,
  ScenarioSummary,
  SiteState,
  VideoJob,
  VideoJobAccepted,
  VisionStatus,
  Worker,
  WorkerEventType,
} from "./types";

const DEFAULT_API_BASE = "/api/v1";

export const API_BASE: string =
  (import.meta.env.VITE_API_BASE as string | undefined) || DEFAULT_API_BASE;

export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly details: Record<string, unknown>;

  constructor(status: number, body: ApiErrorBody) {
    super(body.message);
    this.name = "ApiError";
    this.status = status;
    this.code = body.code;
    this.details = body.details;
  }
}

export async function parseErrorResponse(response: Response): Promise<ApiError> {
  try {
    const payload = (await response.json()) as Partial<ApiErrorEnvelope>;
    if (
      payload &&
      payload.error &&
      typeof payload.error.code === "string" &&
      typeof payload.error.message === "string"
    ) {
      return new ApiError(response.status, {
        code: payload.error.code,
        message: payload.error.message,
        details: payload.error.details ?? {},
      });
    }
  } catch {
    return new ApiError(response.status, {
      code: "http_error",
      message: response.statusText || `HTTP ${response.status}`,
      details: {},
    });
  }
  return new ApiError(response.status, {
    code: "http_error",
    message: response.statusText || `HTTP ${response.status}`,
    details: {},
  });
}

export function getSupervisorKey(): string {
  if (typeof window === "undefined") {
    return "";
  }
  const params = new URLSearchParams(window.location.search);
  const fromUrl = params.get("key");
  if (fromUrl) {
    try {
      window.sessionStorage.setItem("wsrms_supervisor_key", fromUrl);
    } catch {
    }
    params.delete("key");
    const nextSearch = params.toString();
    const nextUrl = `${window.location.pathname}${nextSearch ? `?${nextSearch}` : ""}${window.location.hash}`;
    window.history.replaceState({}, "", nextUrl);
    return fromUrl;
  }
  try {
    return window.sessionStorage.getItem("wsrms_supervisor_key") || "";
  } catch {
    return "";
  }
}

function withSupervisorHeaders(init?: RequestInit): Headers {
  const headers = new Headers(init?.headers);
  const key = getSupervisorKey();
  if (key && !headers.has("X-Supervisor-Key")) {
    headers.set("X-Supervisor-Key", key);
  }
  return headers;
}

export async function apiGet<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`${API_BASE}${path}`, {
    ...init,
    method: "GET",
    headers: withSupervisorHeaders(init),
  });
  if (!response.ok) {
    throw await parseErrorResponse(response);
  }
  return (await response.json()) as T;
}

export async function apiSend<T>(
  path: string,
  method: "POST" | "PUT" | "DELETE",
  body?: unknown,
  init?: RequestInit
): Promise<T> {
  const isFormData = typeof FormData !== "undefined" && body instanceof FormData;
  const headers = withSupervisorHeaders(init);
  if (body !== undefined && !isFormData && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }
  const response = await fetch(`${API_BASE}${path}`, {
    ...init,
    method,
    headers,
    body:
      body === undefined
        ? undefined
        : isFormData
          ? body
          : JSON.stringify(body),
  });
  if (!response.ok) {
    throw await parseErrorResponse(response);
  }
  return (await response.json()) as T;
}

export function getHealth(): Promise<Health> {
  return apiGet<Health>("/health");
}

export function getPublicConfig(): Promise<PublicConfig> {
  return apiGet<PublicConfig>("/config/public");
}

export function getSiteState(): Promise<SiteState> {
  return apiGet<SiteState>("/site/state");
}

export function resetSite(): Promise<SiteState> {
  return apiSend<SiteState>("/site/reset", "POST");
}

export function setEnvironment(body: Partial<Environment>): Promise<SiteState> {
  return apiSend<SiteState>("/site/environment", "PUT", body);
}

export function setWorkerSensors(
  workerId: string,
  body: { heart_rate_bpm?: number; helmet_on?: boolean; vest_on?: boolean }
): Promise<Worker> {
  return apiSend<Worker>(`/workers/${encodeURIComponent(workerId)}/sensors`, "PUT", body);
}

export function moveWorker(
  workerId: string,
  body: { x: number; z: number; mode?: MoveMode }
): Promise<Worker> {
  return apiSend<Worker>(`/workers/${encodeURIComponent(workerId)}/move`, "POST", body);
}

export function sendWorkerEvent(
  workerId: string,
  body: { type: WorkerEventType; active: boolean }
): Promise<Worker> {
  return apiSend<Worker>(`/workers/${encodeURIComponent(workerId)}/events`, "POST", body);
}

export function listScenarios(): Promise<ScenarioSummary[]> {
  return apiGet<ScenarioSummary[]>("/scenarios");
}

export function applyScenario(name: string): Promise<SiteState> {
  return apiSend<SiteState>(`/scenarios/${encodeURIComponent(name)}/apply`, "POST");
}

export function listIncidents(params?: IncidentQueryParams): Promise<IncidentListResponse> {
  const query = new URLSearchParams();
  if (params?.limit !== undefined) query.set("limit", String(params.limit));
  if (params?.offset !== undefined) query.set("offset", String(params.offset));
  if (params?.type !== undefined) query.set("type", params.type);
  if (params?.severity !== undefined) query.set("severity", params.severity);
  if (params?.source !== undefined) query.set("source", params.source);
  if (params?.acknowledged !== undefined) {
    query.set("acknowledged", String(params.acknowledged));
  }
  const qs = query.toString();
  return apiGet<IncidentListResponse>(qs ? `/incidents?${qs}` : "/incidents");
}

export function acknowledgeIncident(id: number): Promise<Incident> {
  return apiSend<Incident>(`/incidents/${id}/acknowledge`, "POST");
}

export function clearIncidents(): Promise<DeleteIncidentsResponse> {
  return apiSend<DeleteIncidentsResponse>("/incidents", "DELETE");
}

export function getVisionStatus(): Promise<VisionStatus> {
  return apiGet<VisionStatus>("/vision/status");
}

export function warmupVision(): Promise<VisionStatus> {
  return apiSend<VisionStatus>("/vision/warmup", "POST");
}

export function buildScanFormData(
  file: File,
  zones: DrawnZone[],
  conf: number,
  logIncidents: boolean
): FormData {
  const form = new FormData();
  form.append("image", file);
  form.append("zones", JSON.stringify(zones));
  form.append("conf", String(conf));
  form.append("log_incidents", logIncidents ? "true" : "false");
  return form;
}

export function scanImage(
  file: File,
  zones: DrawnZone[],
  conf: number,
  logIncidents: boolean
): Promise<ScanResult> {
  const form = buildScanFormData(file, zones, conf, logIncidents);
  return apiSend<ScanResult>("/vision/scan", "POST", form);
}

export function buildVideoFormData(
  file: File,
  zones: DrawnZone[],
  conf: number,
  sampleFps: number,
  logIncidents: boolean
): FormData {
  const form = new FormData();
  form.append("video", file);
  form.append("zones", JSON.stringify(zones));
  form.append("conf", String(conf));
  form.append("sample_fps", String(sampleFps));
  form.append("log_incidents", logIncidents ? "true" : "false");
  return form;
}

export function startVideoJob(
  file: File,
  zones: DrawnZone[],
  conf: number,
  sampleFps: number,
  logIncidents: boolean
): Promise<VideoJobAccepted> {
  const form = buildVideoFormData(file, zones, conf, sampleFps, logIncidents);
  return apiSend<VideoJobAccepted>("/vision/video", "POST", form);
}

export function getVideoJob(jobId: string): Promise<VideoJob> {
  return apiGet<VideoJob>(`/vision/video/${encodeURIComponent(jobId)}`);
}

export function cancelVideoJob(jobId: string): Promise<{ ok: boolean; job_id: string }> {
  return apiSend<{ ok: boolean; job_id: string }>(
    `/vision/video/${encodeURIComponent(jobId)}`,
    "DELETE"
  );
}

export function getDemoClips(): Promise<DemoClipSummary[]> {
  return apiGet<DemoClipSummary[]>("/vision/demo-clips");
}

export function getDemoClipResult(clipId: string): Promise<DemoClipData> {
  return apiGet<DemoClipData>(`/vision/demo-clips/${encodeURIComponent(clipId)}/result`);
}

export function getAnalyticsSummary(): Promise<AnalyticsSummary> {
  return apiGet<AnalyticsSummary>("/analytics/summary");
}

export function getAnalyticsBenchmarks(): Promise<Benchmarks> {
  return apiGet<Benchmarks>("/analytics/benchmarks");
}

export function getAnalyticsArchitecture(): Promise<Architecture> {
  return apiGet<Architecture>("/analytics/architecture");
}

export function getMobilePairingInfo(url?: string, refresh?: boolean): Promise<PairingInfo> {
  const qs = new URLSearchParams();
  if (url) qs.set("url", url);
  if (refresh) qs.set("refresh", "true");
  const suffix = qs.toString() ? `?${qs.toString()}` : "";
  return apiGet<PairingInfo>(`/mobile/pairing-info${suffix}`);
}

export function testMobileConnection(): Promise<{
  ok: boolean;
  checks: Array<{ name: string; ok: boolean; detail: string; fix: string | null }>;
}> {
  return apiGet("/mobile/connection-test");
}

export function getMobileSessions(): Promise<MobileSessionInfo[]> {
  return apiGet<MobileSessionInfo[]>("/mobile/sessions");
}

export function getBroadcasts(): Promise<
  {
    id: string;
    ts: string;
    message: string;
    severity: string;
    target: "all" | string[];
    requires_ack: boolean;
    acks: string[];
  }[]
> {
  return apiGet("/broadcasts");
}

export function createBroadcast(payload: {
  message: string;
  severity: string;
  target: "all" | string[];
  requires_ack: boolean;
}): Promise<{
  id: string;
  ts: string;
  message: string;
  severity: string;
  target: "all" | string[];
  requires_ack: boolean;
  acks: string[];
}> {
  return apiSend("/broadcasts", "POST", JSON.stringify(payload));
}
