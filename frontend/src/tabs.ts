export type TabId = "twin" | "scanner" | "incidents" | "analytics" | "styleguide" | "sounds";

export interface TabDefinition {
  id: TabId;
  label: string;
  hash: string;
}

export const TABS: TabDefinition[] = [
  { id: "twin", label: "Live Site", hash: "#twin" },
  { id: "scanner", label: "Scanner", hash: "#scanner" },
  { id: "incidents", label: "Incidents", hash: "#incidents" },
  { id: "analytics", label: "Reports", hash: "#analytics" },
];

export function parseTabFromHash(hash: string): TabId {
  const normalized = hash.replace(/^#\/?/, "").trim().toLowerCase();
  if (normalized === "styleguide") return "styleguide";
  if (normalized === "sounds") return "sounds";
  const match = TABS.find((tab) => tab.id === normalized);
  return match ? match.id : "twin";
}

export function tabToHash(tab: TabId): string {
  return `#${tab}`;
}
