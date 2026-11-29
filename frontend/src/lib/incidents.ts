import type { Incident, RiskLevel } from "../api/types";

export function mergeIncidentList(
  existing: Incident[],
  incoming: Incident,
  maxItems = 500
): Incident[] {
  const idx = existing.findIndex((item) => item.id === incoming.id);
  if (idx >= 0) {
    const copy = [...existing];
    copy[idx] = incoming;
    return copy;
  }
  const next = [incoming, ...existing];
  next.sort((a, b) => b.id - a.id);
  return next.length > maxItems ? next.slice(0, maxItems) : next;
}

export function mergeIncidentBatch(
  existing: Incident[],
  incoming: Incident[],
  maxItems = 500
): Incident[] {
  const byId = new Map<number, Incident>();
  for (const item of existing) {
    byId.set(item.id, item);
  }
  for (const item of incoming) {
    byId.set(item.id, item);
  }
  const merged = Array.from(byId.values()).sort((a, b) => b.id - a.id);
  return merged.length > maxItems ? merged.slice(0, maxItems) : merged;
}

export function shouldTriggerAlert(
  incident: Incident,
  logLevels: RiskLevel[]
): boolean {
  return !incident.acknowledged && logLevels.includes(incident.severity);
}

export function selectAlertBannerIncident(
  incidents: Incident[],
  logLevels: RiskLevel[],
  dismissedIds: Set<number>
): Incident | null {
  for (const inc of incidents) {
    if (shouldTriggerAlert(inc, logLevels) && !dismissedIds.has(inc.id)) {
      return inc;
    }
  }
  return null;
}

export function formatRelativeTime(ts: string, nowMs = Date.now()): string {
  const parsed = Date.parse(ts);
  if (Number.isNaN(parsed)) return ts;
  const diffSec = Math.max(0, Math.floor((nowMs - parsed) / 1000));
  if (diffSec < 5) return "just now";
  if (diffSec < 60) return `${diffSec}s ago`;
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  return `${Math.floor(diffHr / 24)}d ago`;
}
