import type { StageConnector } from "../hooks/use-stage-connectors";

export function StageConnectors({
  connectors,
  size,
}: {
  connectors: StageConnector[];
  size: { w: number; h: number };
}) {
  if (!connectors.length) return null;
  return (
    <svg className="pipeline-dag-svg" width={size.w} height={size.h} aria-hidden="true">
      {connectors.map((c, idx) => (
        <g key={idx} className="pipeline-dag-edge" data-status={c.status}>
          <path d={c.d} />
          <circle cx={c.x1} cy={c.y1} r="2.2" />
          <circle cx={c.x2} cy={c.y2} r="2.2" />
        </g>
      ))}
    </svg>
  );
}
