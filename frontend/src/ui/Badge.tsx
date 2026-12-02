import type { ReactNode } from "react";

import type { RiskLevel } from "../api/types";
import { LEVEL_STYLES } from "../lib/levels";

type BadgeVariant = "level" | "status" | "neutral" | "accent";
type StatusTone = "ok" | "warn" | "error" | "info";

interface BadgeProps {
  variant?: BadgeVariant;
  level?: RiskLevel;
  tone?: StatusTone;
  className?: string;
  title?: string;
  children: ReactNode;
}

const TONE_CLASSES: Record<StatusTone, string> = {
  ok: "border-level-low/60 bg-level-low-bg text-level-low-fg",
  warn: "border-level-moderate/60 bg-level-moderate-bg text-level-moderate-fg",
  error: "border-level-critical/60 bg-level-critical-bg text-level-critical-fg",
  info: "border-accent/60 bg-accent-strong/25 text-accent",
};

export function Badge({
  variant = "neutral",
  level,
  tone = "info",
  className = "",
  title,
  children,
}: BadgeProps) {
  let colorClass = "border-border-strong bg-surface-2 text-text-secondary";
  if (variant === "level" && level) {
    const style = LEVEL_STYLES[level];
    colorClass = `${style.bgClass} ${style.borderClass} ${style.textClass}`;
  } else if (variant === "status") {
    colorClass = TONE_CLASSES[tone];
  } else if (variant === "accent") {
    colorClass = "border-accent/50 bg-accent-strong/20 text-text-primary";
  }

  return (
    <span
      title={title}
      className={`inline-flex items-center gap-1 rounded border px-2 py-0.5 text-label font-mono font-semibold ${colorClass} ${className}`}
    >
      {children}
    </span>
  );
}
