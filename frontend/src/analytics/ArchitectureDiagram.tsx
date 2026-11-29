import type { Architecture } from "../api/types";

interface ArchitectureDiagramProps {
  architecture: Architecture;
}

const METHODOLOGY_STEPS = ["Capture", "Transmit", "Analyse", "Respond"];

export function ArchitectureDiagram({ architecture }: ArchitectureDiagramProps) {
  const { layers, flows, live } = architecture;
  const layerCount = Math.max(1, layers.length);
  const cardWidth = 230;
  const gap = 64;
  const svgWidth = layerCount * cardWidth + (layerCount - 1) * gap + 40;
  const svgHeight = 250;
  const cardHeight = 186;
  const cardY = 44;

  const dotDurationSec =
    live.messages_per_sec > 0
      ? Math.max(0.6, Math.min(3.5, 4.0 / live.messages_per_sec))
      : 3.5;

  const indexById = new Map(layers.map((layer, idx) => [layer.id, idx]));

  return (
    <section className="rounded-xl border border-slate-800 bg-slate-900/80 p-4">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-sm font-bold uppercase tracking-wider text-slate-100">
            System Architecture Pipeline
          </h2>
          <p className="text-xs font-mono text-slate-400">
            Capture → Transmit → Analyse → Respond (in-process simulated sensing &amp; MQTT bus)
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3 text-xs font-mono">
          <span className="rounded-lg border border-cyan-500/40 bg-cyan-950/50 px-2.5 py-1 text-cyan-200">
            Messages: {live.messages_total}
          </span>
          <span className="rounded-lg border border-emerald-500/40 bg-emerald-950/50 px-2.5 py-1 text-emerald-200">
            Rate: {live.messages_per_sec.toFixed(1)} msg/s
          </span>
          <span className="rounded-lg border border-amber-500/40 bg-amber-950/50 px-2.5 py-1 text-amber-200">
            Incidents: {live.incidents_total}
          </span>
        </div>
      </div>

      <div className="overflow-x-auto">
        <svg
          viewBox={`0 0 ${svgWidth} ${svgHeight}`}
          className="w-full min-w-[920px]"
          role="img"
          aria-label="System Architecture Diagram"
        >
          <defs>
            <marker
              id="arch-arrow"
              markerWidth="8"
              markerHeight="8"
              refX="6"
              refY="4"
              orient="auto"
            >
              <path d="M 0 0 L 8 4 L 0 8 z" fill="#22d3ee" />
            </marker>
          </defs>

          {flows.map((flow, idx) => {
            const fromIdx = indexById.get(flow.from);
            const toIdx = indexById.get(flow.to);
            if (fromIdx === undefined || toIdx === undefined) return null;
            const x1 = 20 + fromIdx * (cardWidth + gap) + cardWidth;
            const x2 = 20 + toIdx * (cardWidth + gap);
            const y = cardY + cardHeight / 2;
            const pathId = `flow-path-${idx}`;
            const d = `M ${x1} ${y} L ${x2 - 4} ${y}`;

            return (
              <g key={`${flow.from}-${flow.to}`}>
                <path
                  id={pathId}
                  d={d}
                  stroke="#0891b2"
                  strokeWidth="2.5"
                  fill="none"
                  markerEnd="url(#arch-arrow)"
                />
                <text
                  x={(x1 + x2) / 2}
                  y={y - 12}
                  textAnchor="middle"
                  fill="#a5f3fc"
                  fontSize="11"
                  fontFamily="monospace"
                >
                  {flow.label}
                </text>
                <circle r="4" fill="#22d3ee">
                  <animateMotion
                    dur={`${dotDurationSec}s`}
                    repeatCount="indefinite"
                    path={d}
                  />
                </circle>
              </g>
            );
          })}

          {layers.map((layer, idx) => {
            const x = 20 + idx * (cardWidth + gap);
            const isSimulated = layer.status === "simulated";
            const badgeFill = isSimulated ? "#78350f" : "#064e3b";
            const badgeStroke = isSimulated ? "#f59e0b" : "#10b981";
            const badgeText = isSimulated ? "#fde68a" : "#a7f3d0";
            const stepLabel = METHODOLOGY_STEPS[idx] ?? layer.title;

            return (
              <g key={layer.id}>
                <text
                  x={x + cardWidth / 2}
                  y={24}
                  textAnchor="middle"
                  fill="#38bdf8"
                  fontSize="13"
                  fontWeight="700"
                  fontFamily="monospace"
                >
                  {stepLabel.toUpperCase()}
                </text>

                <rect
                  x={x}
                  y={cardY}
                  width={cardWidth}
                  height={cardHeight}
                  rx="10"
                  fill="#0f172a"
                  stroke={isSimulated ? "#f59e0b" : "#22d3ee"}
                  strokeWidth="1.5"
                />

                <text
                  x={x + 12}
                  y={cardY + 24}
                  fill="#f8fafc"
                  fontSize="14"
                  fontWeight="700"
                >
                  {layer.title}
                </text>

                <rect
                  x={x + cardWidth - 82}
                  y={cardY + 9}
                  width="70"
                  height="20"
                  rx="10"
                  fill={badgeFill}
                  stroke={badgeStroke}
                  strokeWidth="1"
                />
                <text
                  x={x + cardWidth - 47}
                  y={cardY + 22}
                  textAnchor="middle"
                  fill={badgeText}
                  fontSize="10"
                  fontFamily="monospace"
                  fontWeight="700"
                >
                  {layer.status.toUpperCase()}
                </text>

                {layer.nodes.map((node, nIdx) => (
                  <g key={node}>
                    <rect
                      x={x + 10}
                      y={cardY + 40 + nIdx * 34}
                      width={cardWidth - 20}
                      height="26"
                      rx="5"
                      fill="#1e293b"
                    />
                    <text
                      x={x + 18}
                      y={cardY + 57 + nIdx * 34}
                      fill="#e2e8f0"
                      fontSize="11"
                    >
                      {node.length > 32 ? `${node.slice(0, 30)}…` : node}
                    </text>
                  </g>
                ))}
              </g>
            );
          })}
        </svg>
      </div>
    </section>
  );
}
