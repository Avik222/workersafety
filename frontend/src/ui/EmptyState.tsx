import type { ReactNode } from "react";

interface EmptyStateProps {
  icon?: ReactNode;
  title: string;
  description?: string;
  className?: string;
}

export function EmptyState({
  icon,
  title,
  description,
  className = "",
}: EmptyStateProps) {
  return (
    <div
      className={`flex flex-col items-center justify-center rounded-control border border-border-subtle bg-surface-2/50 p-4 text-center ${className}`}
    >
      {icon && <div className="mb-1.5 text-text-muted">{icon}</div>}
      <div className="text-body font-medium text-text-secondary">{title}</div>
      {description && (
        <p className="mt-1 text-label text-text-muted">{description}</p>
      )}
    </div>
  );
}
