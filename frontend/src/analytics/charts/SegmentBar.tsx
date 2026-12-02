import type { RiskLevel } from "../../api/types";
import { LEVEL_STYLES } from "../../lib/levels";
import { EmptyState, Panel, PanelHeader } from "../../ui";

interface SegmentBarProps {
  title: string;
  bySeverity: Record<string, number>;
  emptyHint: string;
}

const ORDER: RiskLevel[] = ["CRITICAL", "HIGH", "MODERATE", "LOW"];

export function SegmentBar({ title, bySeverity, emptyHint }: SegmentBarProps) {
  const entries = ORDER.map((lvl) => ({
    level: lvl,
    count: bySeverity[lvl] ?? 0,
  })).filter((e) => e.count > 0);
  const total = entries.reduce((acc, e) => acc + e.count, 0);

  return (
    <Panel className="p-4">
      <PanelHeader title={title} />
      {total === 0 ? (
        <EmptyState title="No incidents logged" description={emptyHint} />
      ) : (
        <div className="space-y-3">
          <p className="sr-only">
            {title}:{" "}
            {entries.map((e) => `${e.level} ${e.count}`).join(", ")}.
          </p>
          <div className="flex h-4 w-full overflow-hidden rounded-full bg-surface-0">
            {entries.map(({ level, count }) => (
              <div
                key={level}
                style={{
                  width: `${(count / total) * 100}%`,
                  backgroundColor: LEVEL_STYLES[level].hex,
                }}
                title={`${level}: ${count}`}
                className="h-full"
              />
            ))}
          </div>
          <div className="flex flex-wrap gap-3 text-label font-mono">
            {entries.map(({ level, count }) => (
              <span
                key={level}
                className="inline-flex items-center gap-1.5 text-text-primary"
              >
                <span
                  style={{ backgroundColor: LEVEL_STYLES[level].hex }}
                  className="h-2.5 w-2.5 rounded-full inline-block"
                />
                {level}: {count}
              </span>
            ))}
          </div>
        </div>
      )}
    </Panel>
  );
}
