export interface WorkerSession {
  token: string;
  expiresAt: string;
  workerId: string;
  workerName: string;
}

const SESSION_STORAGE_KEY = "wsrms_worker_session";

export function loadSession(): WorkerSession | null {
  try {
    const raw = window.localStorage.getItem(SESSION_STORAGE_KEY);
    if (!raw) {
      return null;
    }
    const parsed = JSON.parse(raw) as Partial<WorkerSession>;
    if (
      typeof parsed.token !== "string" ||
      typeof parsed.expiresAt !== "string" ||
      typeof parsed.workerId !== "string" ||
      typeof parsed.workerName !== "string"
    ) {
      clearSession();
      return null;
    }
    const expMs = Date.parse(parsed.expiresAt);
    if (!Number.isFinite(expMs) || expMs <= Date.now()) {
      clearSession();
      return null;
    }
    return {
      token: parsed.token,
      expiresAt: parsed.expiresAt,
      workerId: parsed.workerId,
      workerName: parsed.workerName,
    };
  } catch {
    return null;
  }
}

export function saveSession(session: WorkerSession): void {
  try {
    window.localStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(session));
  } catch {
  }
}

export function clearSession(): void {
  try {
    window.localStorage.removeItem(SESSION_STORAGE_KEY);
  } catch {
  }
}
