import { ApiError } from "../api/client";
import { postMobileEvent, type MobileEventPayload } from "./api/client";

const QUEUE_STORAGE_KEY = "wsrms_worker_offline_queue";
const PRIORITY_TYPES = new Set(["sos", "fall_confirmed"]);
const INITIAL_RETRY_MS = 1000;
const MAX_RETRY_MS = 30000;

export interface QueuedMobileEvent extends MobileEventPayload {}

export interface OfflineQueueSnapshot {
  length: number;
  syncing: boolean;
  warning: string | null;
  lastError: string | null;
}

function generateClientId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `${Date.now().toString(16)}-${Math.random().toString(16).slice(2, 10)}`;
}

export class OfflineEventQueue {
  private items: QueuedMobileEvent[] = [];
  private maxItems: number;
  private token: string | null = null;
  private syncing = false;
  private warning: string | null = null;
  private lastError: string | null = null;
  private retryDelayMs = INITIAL_RETRY_MS;
  private retryTimer: number | null = null;
  private listeners = new Set<(snap: OfflineQueueSnapshot) => void>();
  private sender: typeof postMobileEvent;

  constructor(maxItems = 100, sender: typeof postMobileEvent = postMobileEvent) {
    this.maxItems = Math.max(1, maxItems);
    this.sender = sender;
    this.load();
  }

  setMaxItems(maxItems: number): void {
    this.maxItems = Math.max(1, maxItems);
    this.enforceCap();
    this.save();
    this.notify();
  }

  setToken(token: string | null): void {
    this.token = token;
    if (token) {
      void this.flush();
    } else if (this.retryTimer !== null) {
      window.clearTimeout(this.retryTimer);
      this.retryTimer = null;
    }
  }

  subscribe(listener: (snap: OfflineQueueSnapshot) => void): () => void {
    this.listeners.add(listener);
    listener(this.snapshot());
    return () => {
      this.listeners.delete(listener);
    };
  }

  snapshot(): OfflineQueueSnapshot {
    return {
      length: this.items.length,
      syncing: this.syncing,
      warning: this.warning,
      lastError: this.lastError,
    };
  }

  private notify(): void {
    const snap = this.snapshot();
    for (const cb of this.listeners) {
      cb(snap);
    }
  }

  private load(): void {
    try {
      const raw = window.localStorage.getItem(QUEUE_STORAGE_KEY);
      if (!raw) {
        return;
      }
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        this.items = parsed;
      }
    } catch {
      this.items = [];
    }
  }

  private save(): void {
    try {
      window.localStorage.setItem(QUEUE_STORAGE_KEY, JSON.stringify(this.items));
    } catch {
    }
  }

  private enforceCap(): void {
    if (this.items.length <= this.maxItems) {
      return;
    }
    const overflow = this.items.length - this.maxItems;
    this.items.splice(this.items.length - overflow, overflow);
    this.warning = `Offline queue full (max ${this.maxItems}): dropped ${overflow} oldest event(s).`;
  }

  enqueue(type: string, payload: Record<string, unknown> = {}): QueuedMobileEvent {
    const item: QueuedMobileEvent = {
      client_id: generateClientId(),
      ts: new Date().toISOString(),
      type,
      payload,
    };
    if (PRIORITY_TYPES.has(type)) {
      const firstNonPriority = this.items.findIndex((x) => !PRIORITY_TYPES.has(x.type));
      if (firstNonPriority === -1) {
        this.items.push(item);
      } else {
        this.items.splice(firstNonPriority, 0, item);
      }
    } else {
      this.items.push(item);
    }
    this.enforceCap();
    this.save();
    this.notify();
    void this.flush();
    return item;
  }

  async flush(): Promise<void> {
    if (this.syncing || !this.token || this.items.length === 0) {
      return;
    }
    if (typeof navigator !== "undefined" && navigator.onLine === false) {
      return;
    }

    this.syncing = true;
    this.notify();

    try {
      while (this.items.length > 0 && this.token) {
        if (typeof navigator !== "undefined" && navigator.onLine === false) {
          break;
        }
        const head = this.items[0];
        try {
          await this.sender(this.token, head);
          this.items.shift();
          this.retryDelayMs = INITIAL_RETRY_MS;
          this.lastError = null;
          this.save();
          this.notify();
        } catch (err) {
          if (err instanceof ApiError && err.status >= 400 && err.status < 500 && err.status !== 401 && err.status !== 429) {
            this.items.shift();
            this.lastError = `Dropped invalid event (${head.type}): ${err.message}`;
            this.save();
            this.notify();
            continue;
          }
          const delay = this.retryDelayMs;
          this.retryDelayMs = Math.min(MAX_RETRY_MS, this.retryDelayMs * 2);
          if (this.retryTimer !== null) {
            window.clearTimeout(this.retryTimer);
          }
          this.retryTimer = window.setTimeout(() => {
            this.retryTimer = null;
            void this.flush();
          }, delay);
          break;
        }
      }
    } finally {
      this.syncing = false;
      this.notify();
    }
  }

  clear(): void {
    this.items = [];
    this.warning = null;
    this.lastError = null;
    this.save();
    this.notify();
  }
}
