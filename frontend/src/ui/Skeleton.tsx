interface SkeletonProps {
  className?: string;
}

export function Skeleton({ className = "h-24 w-full" }: SkeletonProps) {
  return (
    <div
      aria-hidden="true"
      className={`animate-pulse rounded-panel border border-border-subtle bg-surface-1 ${className}`}
    />
  );
}
