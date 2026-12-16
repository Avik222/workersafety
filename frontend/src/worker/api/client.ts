import { ApiError } from "../../api/client";
import type {
  ApiErrorEnvelope,
  PhoneInfo,
  PublicConfig,
  RiskLevel,
  ScanResult,
  Worker,
} from "../../api/types";
import { clearSession } from "../session";

const DEFAULT_WORKER_API_BASE = "/api/v1";

export const WORKER_API_BASE: string =
  (import.meta.env.VITE_WORKER_API_BASE as string | undefined) ||
  DEFAULT_WORKER_API_BASE;

export interface MobileWorkerListItem {
  id: string;
  name: string;
  phone_online: boolean;
}

export interface PairResponse {
  token: string;
  expires_at: string;
  worker: { id: string; name: string };
}

export interface MobileAlert {
  id: string;
  ts: string;
  kind: "zone_warning" | "risk_level" | "help_acknowledged" | "device" | "broadcast";
  severity: RiskLevel;
  message: string;
  requires_ack: boolean;
  acknowledged: boolean;
}

export interface Broadcast {
  id: string;
  ts: string;
  message: string;
  severity: RiskLevel;
  target: "all" | string[];
  requires_ack: boolean;
  acks: string[];
}

export interface MobileMeResponse {
  worker: Worker;
  phone: PhoneInfo;
  active_alerts: MobileAlert[];
  pending_broadcasts: Broadcast[];
}

export interface MobileTelemetryPayload {
  ts: string;
  battery_pct?: number;
  charging?: boolean;
  helmet_on?: boolean;
  vest_on?: boolean;
  heart_rate_bpm?: number;
  heart_rate_source?: "simulated" | "manual";
  motion: { state: "still" | "walking" | "unknown" };
}

export interface MobileEventPayload {
  client_id: string;
  ts: string;
  type: string;
  payload: Record<string, unknown>;
}

export interface MobileEventResponse {
  accepted: boolean;
  duplicate: boolean;
  incident_id: number | null;
}

export interface MobilePpeScanResponse {
  scan: ScanResult;
  helmet: "worn" | "missing" | "unknown";
  vest: "worn" | "missing" | "unknown";
  passed: boolean;
  message: string;
}

type UnauthorizedHandler = (message: string) => void;
let unauthorizedHandler: UnauthorizedHandler | null = null;

export function setUnauthorizedHandler(handler: UnauthorizedHandler | null): void {
  unauthorizedHandler = handler;
}

async function parseJsonOrThrow<T>(response: Response): Promise<T> {
  if (response.status === 401) {
    clearSession();
    if (unauthorizedHandler) {
      unauthorizedHandler("Session ended, please pair again");
    }
  }
  const text = await response.text();
  if (!response.ok) {
    let parsed: ApiErrorEnvelope | null = null;
    try {
      parsed = JSON.parse(text) as ApiErrorEnvelope;
    } catch {
      parsed = null;
    }
    if (parsed && parsed.error) {
      throw new ApiError(response.status, parsed.error);
    }
    throw new ApiError(response.status, {
      code: "http_error",
      message: text || response.statusText,
      details: {},
    });
  }
  return (text ? JSON.parse(text) : null) as T;
}

function authHeaders(token: string, json = true): Record<string, string> {
  const headers: Record<string, string> = {
    Authorization: `Bearer ${token}`,
  };
  if (json) {
    headers["Content-Type"] = "application/json";
  }
  return headers;
}

export async function getMobilePublicConfig(): Promise<PublicConfig> {
  const res = await fetch(`${WORKER_API_BASE}/config/public`);
  return parseJsonOrThrow<PublicConfig>(res);
}

export async function getMobileWorkers(): Promise<MobileWorkerListItem[]> {
  const res = await fetch(`${WORKER_API_BASE}/mobile/workers`);
  return parseJsonOrThrow<MobileWorkerListItem[]>(res);
}

export async function pairMobileWorker(
  workerId: string,
  pinOrCode: string,
  deviceLabel?: string,
  pairToken = ""
): Promise<PairResponse> {
  const isSixDigit = /^\d{6}$/.test(pinOrCode);
  const res = await fetch(`${WORKER_API_BASE}/mobile/pair`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      worker_id: workerId,
      pin: isSixDigit || pairToken ? "" : pinOrCode,
      pair_token: pairToken,
      code: isSixDigit ? pinOrCode : "",
      device: {
        label: deviceLabel || undefined,
        user_agent: typeof navigator !== "undefined" ? navigator.userAgent : undefined,
      },
    }),
  });
  return parseJsonOrThrow<PairResponse>(res);
}

export async function reportPairingStep(payload: {
  token?: string;
  code?: string;
  step: "phone_opened" | "worker_chosen" | "connected";
  worker_id?: string;
}): Promise<void> {
  await fetch(`${WORKER_API_BASE}/mobile/pairing-step`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  }).catch(() => {});
}

export async function unpairMobileWorker(token: string): Promise<{ ok: boolean }> {
  const res = await fetch(`${WORKER_API_BASE}/mobile/unpair`, {
    method: "POST",
    headers: authHeaders(token),
  });
  return parseJsonOrThrow<{ ok: boolean }>(res);
}

export async function getMobileMe(token: string): Promise<MobileMeResponse> {
  const res = await fetch(`${WORKER_API_BASE}/mobile/me`, {
    headers: authHeaders(token, false),
  });
  return parseJsonOrThrow<MobileMeResponse>(res);
}

export async function postMobileTelemetry(
  token: string,
  payload: MobileTelemetryPayload
): Promise<{ ok: boolean }> {
  const res = await fetch(`${WORKER_API_BASE}/mobile/telemetry`, {
    method: "POST",
    headers: authHeaders(token),
    body: JSON.stringify(payload),
  });
  return parseJsonOrThrow<{ ok: boolean }>(res);
}

export async function postMobileEvent(
  token: string,
  payload: MobileEventPayload
): Promise<MobileEventResponse> {
  const res = await fetch(`${WORKER_API_BASE}/mobile/events`, {
    method: "POST",
    headers: authHeaders(token),
    body: JSON.stringify(payload),
  });
  return parseJsonOrThrow<MobileEventResponse>(res);
}

export async function postMobilePpeScan(
  token: string,
  file: File,
  conf?: number
): Promise<MobilePpeScanResponse> {
  const form = new FormData();
  form.append("image", file);
  if (conf !== undefined) {
    form.append("conf", String(conf));
  }
  const res = await fetch(`${WORKER_API_BASE}/mobile/ppe-scan`, {
    method: "POST",
    headers: authHeaders(token, false),
    body: form,
  });
  return parseJsonOrThrow<MobilePpeScanResponse>(res);
}
