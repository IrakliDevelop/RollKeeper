import { useId } from 'react';
import type { Point } from '@fieldnotes/core';

interface BandProps {
  start: Point;
  line: string;
  radius: number;
  color: string;
}

// A round-capped stroke is the union of the circles along the route.
// The start circle also covers a route with just one point.
function Band({ start, line, radius, color }: BandProps) {
  if (radius <= 0) return null;
  return (
    <>
      <circle cx={start.x} cy={start.y} r={radius} fill={color} />
      <polyline
        points={line}
        fill="none"
        stroke={color}
        strokeWidth={2 * radius}
        strokeLinejoin="round"
        strokeLinecap="round"
      />
    </>
  );
}

export function RouteCoverage({
  start,
  line,
  radius,
  unitsPerPixel,
  width,
  height,
}: Omit<BandProps, 'color'> & {
  unitsPerPixel: number;
  width: number;
  height: number;
}) {
  const mask = useId();
  if (radius <= 0) return null;
  const inside = Math.max(0, radius - 1.75 * unitsPerPixel);
  return (
    <g pointerEvents="none">
      <g opacity={0.24}>
        <Band
          start={start}
          line={line}
          radius={radius}
          color="var(--brass-fill)"
        />
      </g>
      <mask
        id={mask}
        maskUnits="userSpaceOnUse"
        x={0}
        y={0}
        width={width}
        height={height}
      >
        <rect width={width} height={height} fill="white" />
        <Band start={start} line={line} radius={inside} color="black" />
      </mask>
      <g mask={`url(#${mask})`}>
        <Band
          start={start}
          line={line}
          radius={radius + 1.75 * unitsPerPixel}
          color="var(--on-brass)"
        />
        <Band
          start={start}
          line={line}
          radius={radius}
          color="var(--brass-fill)"
        />
      </g>
    </g>
  );
}
