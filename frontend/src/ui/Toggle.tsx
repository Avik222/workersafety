import type { ReactNode } from "react";

interface ToggleProps {
  pressed: boolean;
  onToggle: () => void;
  children: ReactNode;
  activeTone?: "ok" | "danger" | "accent";
  className?: string;
  title?: string;
}

const ACTIVE_CLASSES: Record<"ok" | "danger" | "accent", string> = {
  ok: "border-level-low/60 bg-level-low-bg text-level-low-fg",
  danger: "border-level-critical/70 bg-level-critical-bg text-level-critical-fg",
  accent: "border-accent/60 bg-accent-strong/30 text-text-primary",
};

export function Toggle({
  pressed,
  onToggle,
  children,
  activeTone = "accent",
  className = "",
  title,
}: ToggleProps) {
  return (
    <button
      type="button"
      aria-pressed={pressed}
      title={title}
      onClick={onToggle}
      className={`touch-target inline-flex items-center justify-center gap-1.5 rounded-control border px-2.5 py-1.5 text-xs font-medium transition ${
        pressed
          ? ACTIVE_CLASSES[activeTone]
          : "border-border-strong bg-surface-2 text-text-secondary hover:border-accent/50 hover:text-text-primary"
      } ${className}`}
    >
      {children}
    </button>
  );
}
