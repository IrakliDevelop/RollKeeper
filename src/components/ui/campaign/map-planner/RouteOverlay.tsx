import type { Waypoint } from './plan';

export function RouteOverlay({
  points,
  radius,
}: {
  points: Waypoint[];
  radius: number;
}) {
  const line = points.map(p => p.x + ',' + p.y).join(' ');
  const dot = points[0];
  return (
    <>
      <g
        pointerEvents="none"
        fill="none"
        strokeLinejoin="round"
        strokeLinecap="round"
      >
        {radius > 0 && dot && (
          <g opacity="0.32">
            <circle cx={dot.x} cy={dot.y} r={radius} fill="var(--brass-fill)" />
            <polyline
              points={line}
              stroke="var(--brass-fill)"
              strokeWidth={radius * 2}
            />
          </g>
        )}
        <polyline
          points={line}
          vectorEffect="non-scaling-stroke"
          stroke="var(--on-brass)"
          strokeWidth={5}
        />
        <polyline
          points={line}
          vectorEffect="non-scaling-stroke"
          stroke="var(--brass-fill)"
          strokeWidth={3}
        />
      </g>
      {points.map(p => (
        <g key={p.id} data-waypoint={p.id} className="cursor-grab touch-none">
          <circle
            cx={p.x}
            cy={p.y}
            r={0.01}
            vectorEffect="non-scaling-stroke"
            stroke="var(--on-brass)"
            strokeWidth={11}
          />
          <circle
            cx={p.x}
            cy={p.y}
            r={0.01}
            vectorEffect="non-scaling-stroke"
            stroke="var(--brass-fill)"
            strokeWidth={7}
          />
          <circle
            cx={p.x}
            cy={p.y}
            r={0.01}
            vectorEffect="non-scaling-stroke"
            stroke="transparent"
            strokeWidth={44}
          />
        </g>
      ))}
    </>
  );
}
