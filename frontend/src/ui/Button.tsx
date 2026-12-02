import type { ButtonHTMLAttributes, ReactNode } from "react";

type ButtonVariant = "primary" | "secondary" | "danger" | "ghost";
type ButtonSize = "sm" | "md";

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  iconOnly?: boolean;
  children: ReactNode;
}

const VARIANT_CLASSES: Record<ButtonVariant, string> = {
  primary:
    "border-accent/60 bg-accent-strong/30 text-text-primary hover:bg-accent-strong/50",
  secondary:
    "border-border-strong bg-surface-2 text-text-secondary hover:border-accent/60 hover:text-text-primary",
  danger:
    "border-level-critical/60 bg-level-critical-bg text-level-critical-fg hover:brightness-110",
  ghost:
    "border-transparent bg-transparent text-text-secondary hover:bg-surface-2 hover:text-text-primary",
};

const SIZE_CLASSES: Record<ButtonSize, string> = {
  sm: "px-2.5 py-1 text-xs",
  md: "px-3 py-1.5 text-body",
};

export function Button({
  variant = "secondary",
  size = "sm",
  iconOnly = false,
  className = "",
  type = "button",
  children,
  ...rest
}: ButtonProps) {
  const paddingClass = iconOnly ? "p-1.5" : SIZE_CLASSES[size];
  return (
    <button
      type={type}
      className={`touch-target inline-flex items-center justify-center gap-1.5 rounded-control border font-medium transition disabled:cursor-not-allowed disabled:opacity-45 ${VARIANT_CLASSES[variant]} ${paddingClass} ${className}`}
      {...rest}
    >
      {children}
    </button>
  );
}
