import type { PublicConfig, Worker } from "../../api/types";

interface SiteMiniMapProps {
  config: PublicConfig;
  currentWorker: Worker | null;
  onTapPosition: (x: number, z: number) => void;
}

export function mapTapToSitePosition(
  clientX: number,
  clientY: number,
  rect: { left: number; top: number; width: number; height: number },
  bounds: { x_min: number; x_max: number; z_min: number; z_max: number }
): { x: number; z: number } {
  const nx = rect.width > 0 ? (clientX - rect.left) / rect.width : 0.5;
  const nz = rect.height > 0 ? (clientY - rect.top) / rect.height : 0.5;
  const clampedX = Math.max(0, Math.min(1, nx));
  const clampedZ = Math.max(0, Math.min(1, nz));
  const x = bounds.x_min + clampedX * (bounds.x_max - bounds.x_min);
  const z = bounds.z_min + clampedZ * (bounds.z_max - bounds.z_min);
  return {
    x: Number(x.toFixed(2)),
    z: Number(z.toFixed(2)),
  };
}

export function SiteMiniMap({
  config,
  currentWorker,
  onTapPosition,
}: SiteMiniMapProps) {
  const { bounds, zones } = config.site;
  const width = bounds.x_max - bounds.x_min;
  const height = bounds.z_max - bounds.z_min;

  const toSvgX = (x: number) => ((x - bounds.x_min) / width) * 100;
  const toSvgY = (z: number) => ((z - bounds.z_min) / height) * 100;

  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between text-xs">
        <span className="font-medium text-text-secondary">
          Simulated location check-in
        </span>
        <span className="text-[11px] text-text-muted">Tap map to walk</span>
      </div>
      <svg
        viewBox="0 0 100 100"
        onClick={(e) => {
          const rect = e.currentTarget.getBoundingClientRect();
          const pos = mapTapToSitePosition(e.clientX, e.clientY, rect, bounds);
          onTapPosition(pos.x, pos.z);
        }}
        className="h-52 w-full cursor-crosshair rounded-control border border-border-subtle bg-surface-2"
      >
        <rect
          x={2}
          y={2}
          width={96}
          height={96}
          fill="none"
          stroke="#334155"
          strokeDasharray="2 2"
          strokeWidth={0.8}
        />
        {zones.map((z) => {
          const cx = toSvgX(z.center.x);
          const cy = toSvgY(z.center.z);
          const r = (z.radius / width) * 100;
          return (
            <g key={z.id}>
              <circle
                cx={cx}
                cy={cy}
                r={r}
                fill={z.color}
                fillOpacity={0.18}
                stroke={z.color}
                strokeWidth={0.8}
              />
              <text
                x={cx}
                y={cy}
                textAnchor="middle"
                dominantBaseline="middle"
                fill="#cbd5e1"
                fontSize={3.2}
              >
                {z.name.split(" ")[0]}
              </text>
            </g>
          );
        })}
        {currentWorker && (
          <circle
            cx={toSvgX(currentWorker.position.x)}
            cy={toSvgY(currentWorker.position.z)}
            r={2.8}
            fill="#22d3ee"
            stroke="#060b16"
            strokeWidth={0.9}
          />
        )}
      </svg>
      <div className="text-[11px] text-text-muted">
        Real GPS is not mapped to the simulated site.
      </div>
    </div>
  );
}
