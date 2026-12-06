import { PlannerGridOverlay } from './PlannerGridOverlay';
import type { PlannerGrid } from './plannerGrid';
import { RouteCoverage } from './RouteCoverage';
import { useOverlayViewport } from './useOverlayViewport';
import type { Waypoint } from './plan';

export function RouteOverlay({
  grid,
  points,
  radius,
  label,
  width,
  height,
}: {
  grid?: Pick<PlannerGrid, 'shape' | 'cellsAcross'>;
  points: Waypoint[];
  radius: number;
  label?: string;
  width: number;
  height: number;
}) {
  const line = points.map(p => p.x + ',' + p.y).join(' ');
  const start = points[0];
  const last = points.at(-1);
  const { ref, unitsPerPixel, right, top } = useOverlayViewport();
  const labelLeft =
    last &&
    label &&
    last.x + (label.length * 10 + 28) * unitsPerPixel > Math.min(width, right);
  const labelBelow = last && last.y - 40 * unitsPerPixel < Math.max(0, top);

  return (
    <g ref={ref}>
      {grid && (
        <PlannerGridOverlay
          grid={grid}
          width={width}
          height={height}
          unitsPerPixel={unitsPerPixel}
        />
      )}
      {start && (
        <RouteCoverage
          start={start}
          line={line}
          radius={radius}
          unitsPerPixel={unitsPerPixel}
          width={width}
          height={height}
        />
      )}
      <g
        pointerEvents="none"
        fill="none"
        strokeLinejoin="round"
        strokeLinecap="round"
      >
        <polyline
          points={line}
          vectorEffect="non-scaling-stroke"
          stroke="var(--on-brass)"
          strokeWidth={6.5}
        />
        <polyline
          points={line}
          vectorEffect="non-scaling-stroke"
          stroke="var(--brass-fill)"
          strokeWidth={3.5}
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
      {last && label && (
        <g
          pointerEvents="none"
          aria-hidden="true"
          transform={`translate(${last.x} ${last.y}) scale(${unitsPerPixel})`}
        >
          <foreignObject
            x={labelLeft ? -10 : 10}
            y={labelBelow ? 8 : -8}
            width={1}
            height={1}
            overflow="visible"
          >
            <span
              className="type-num-md bg-surface-elevated text-heading border-heading absolute rounded-sm border px-2 py-1 whitespace-nowrap tabular-nums"
              style={{
                transform: `translate(${labelLeft ? '-100%' : '0'},${labelBelow ? '0' : '-100%'})`,
              }}
            >
              {label}
            </span>
          </foreignObject>
        </g>
      )}
    </g>
  );
}
