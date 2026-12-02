import type { ReactNode } from "react";

interface FieldProps {
  label: string;
  valueText?: string;
  htmlFor?: string;
  children: ReactNode;
  className?: string;
}

export function Field({
  label,
  valueText,
  htmlFor,
  children,
  className = "",
}: FieldProps) {
  return (
    <div className={`space-y-1 ${className}`}>
      <div className="flex items-center justify-between gap-2 text-label">
        <label htmlFor={htmlFor} className="text-text-secondary">
          {label}
        </label>
        {valueText !== undefined && (
          <span className="font-mono text-accent">{valueText}</span>
        )}
      </div>
      {children}
    </div>
  );
}
