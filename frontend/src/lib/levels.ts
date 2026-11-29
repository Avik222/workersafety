import type { RiskLevel } from "../api/types";

export interface LevelStyle {
  label: string;
  hex: string;
  borderHex: string;
  bgClass: string;
  borderClass: string;
  textClass: string;
}

export const LEVEL_STYLES: Record<RiskLevel, LevelStyle> = {
  LOW: {
    label: "LOW",
    hex: "#22c55e",
    borderHex: "#4ade80",
    bgClass: "bg-emerald-950/90",
    borderClass: "border-emerald-400",
    textClass: "text-emerald-200",
  },
  MODERATE: {
    label: "MODERATE",
    hex: "#f59e0b",
    borderHex: "#fbbf24",
    bgClass: "bg-amber-950/90",
    borderClass: "border-amber-400",
    textClass: "text-amber-200",
  },
  HIGH: {
    label: "HIGH",
    hex: "#f97316",
    borderHex: "#fb923c",
    bgClass: "bg-orange-950/90",
    borderClass: "border-orange-400",
    textClass: "text-orange-200",
  },
  CRITICAL: {
    label: "CRITICAL",
    hex: "#ef4444",
    borderHex: "#f87171",
    bgClass: "bg-red-950/95",
    borderClass: "border-red-400",
    textClass: "text-red-100",
  },
};

export function formatBadge(worker: {
  name: string;
  risk: { score: number; level: RiskLevel };
}): string {
  return `${worker.name} | Score: ${worker.risk.score} (${worker.risk.level})`;
}
