import { useId } from 'react';
import { cellWidth, type PlannerGrid } from './plannerGrid';

export function PlannerGridOverlay({
  grid,
  width,
  height,
  unitsPerPixel,
}: {
  grid: Pick<PlannerGrid, 'shape' | 'cellsAcross'>;
  width: number;
  height: number;
  unitsPerPixel: number;
}) {
  const id = useId();
  const w = cellWidth(width, grid.cellsAcross);
  const side = w / Math.sqrt(3);
  const hex = grid.shape === 'hex';
  const h = hex ? 3 * side : w;
  const path = hex
    ? `M0 0 ${w / 2} ${side / 2} ${w} 0 M${w / 2} ${side / 2} V${1.5 * side} L${w} ${2 * side} V${h} M${w / 2} ${1.5 * side} L0 ${2 * side} V${h}`
    : `M0 0 H${w} V${w} H0 Z`;
  return (
    <g pointerEvents="none" aria-hidden="true">
      <defs>
        <pattern id={id} patternUnits="userSpaceOnUse" width={w} height={h}>
          <path
            d={path}
            fill="none"
            stroke="var(--surface)"
            strokeOpacity={0.55}
            strokeWidth={unitsPerPixel * 2.25}
          />
          <path
            d={path}
            fill="none"
            stroke="var(--heading)"
            strokeOpacity={0.68}
            strokeWidth={unitsPerPixel * 0.85}
          />
        </pattern>
      </defs>
      <rect width={width} height={height} fill={`url(#${id})`} />
    </g>
  );
}
