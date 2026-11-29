import type { RiskLevel } from "../../api/types";
import { LEVEL_STYLES } from "../../lib/levels";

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
    <section className="rounded-xl border border-slate-800 bg-slate-900/80 p-4">
      <h3 className="mb-3 text-xs font-semibold uppercase tracking-wider text-slate-200">
        {title}
      </h3>
      {total === 0 ? (
        <p className="text-xs text-slate-400">{emptyHint}</p>
      ) : (
        <div className="space-y-3">
          <div className="flex h-4 w-full overflow-hidden rounded-full bg-slate-800">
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
          <div className="flex flex-wrap gap-3 text-xs font-mono">
            {entries.map(({ level, count }) => (
              <span key={level} className="inline-flex items-center gap-1.5 text-slate-200">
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
    </section>
  );
}
