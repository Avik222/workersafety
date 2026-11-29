interface BarListProps {
  title: string;
  counts: Record<string, number>;
  emptyHint: string;
}

export function BarList({ title, counts, emptyHint }: BarListProps) {
  const entries = Object.entries(counts).sort((a, b) => b[1] - a[1]);
  const maxVal = entries.length > 0 ? entries[0][1] : 1;

  return (
    <section className="rounded-xl border border-slate-800 bg-slate-900/80 p-4">
      <h3 className="mb-3 text-xs font-semibold uppercase tracking-wider text-slate-200">
        {title}
      </h3>
      {entries.length === 0 ? (
        <p className="text-xs text-slate-400">{emptyHint}</p>
      ) : (
        <div className="space-y-2">
          {entries.map(([label, count]) => {
            const pct = Math.max(4, (count / maxVal) * 100);
            return (
              <div key={label} className="space-y-0.5 text-xs font-mono">
                <div className="flex justify-between text-slate-300">
                  <span>{label}</span>
                  <span className="text-cyan-300">{count}</span>
                </div>
                <div className="h-2 w-full overflow-hidden rounded bg-slate-800">
                  <div
                    style={{ width: `${pct}%` }}
                    className="h-full rounded bg-cyan-500"
                  />
                </div>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
