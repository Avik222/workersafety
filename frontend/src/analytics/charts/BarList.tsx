import { EmptyState, Panel, PanelHeader } from "../../ui";

interface BarListProps {
  title: string;
  counts: Record<string, number>;
  emptyHint: string;
}

export function BarList({ title, counts, emptyHint }: BarListProps) {
  const entries = Object.entries(counts).sort((a, b) => b[1] - a[1]);
  const maxVal = entries.length > 0 ? entries[0][1] : 1;

  return (
    <Panel className="p-4">
      <PanelHeader title={title} />
      {entries.length === 0 ? (
        <EmptyState title="No incidents logged" description={emptyHint} />
      ) : (
        <>
          <p className="sr-only">
            {title}:{" "}
            {entries.map(([label, count]) => `${label} ${count}`).join(", ")}.
          </p>
          <div className="space-y-2.5">
            {entries.map(([label, count]) => {
              const pct = Math.max(4, (count / maxVal) * 100);
              return (
                <div key={label} className="space-y-1 text-label font-mono">
                  <div className="flex justify-between gap-2 text-text-secondary">
                    <span className="break-words">{label}</span>
                    <span className="text-accent shrink-0">{count}</span>
                  </div>
                  <div className="h-2 w-full overflow-hidden rounded bg-surface-0">
                    <div
                      style={{ width: `${pct}%` }}
                      className="h-full rounded bg-accent"
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </>
      )}
    </Panel>
  );
}
