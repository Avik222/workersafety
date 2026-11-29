export type VisionModelState =
  | "not_loaded"
  | "loading"
  | "loaded"
  | "fallback"
  | "unavailable";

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
