import type { ReactNode } from "react";

interface StatProps {
  label: string;
  value: ReactNode;
  sublabel?: string;
  className?: string;
}

export function Stat({ label, value, sublabel, className = "" }: StatProps) {
  return (
    <div
      className={`rounded-control border border-border-subtle bg-surface-2/80 px-2.5 py-1.5 ${className}`}
    >
      <div className="text-label text-text-muted">{label}</div>
      <div className="mt-0.5 font-mono text-body font-semibold text-text-primary">
        {value}
      </div>
      {sublabel && (
        <div className="text-label font-mono text-text-muted">{sublabel}</div>
      )}
    </div>
  );
}
