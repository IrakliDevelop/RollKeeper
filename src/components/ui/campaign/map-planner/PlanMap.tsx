import { useId, useRef, useState } from 'react';
import type { KeyboardEvent, PointerEvent } from 'react';
import type { Point } from '@fieldnotes/core';
import { Button } from '@/components/ui/forms/button';
import { UndoPointButton } from './UndoPointButton';
import { RouteOverlay } from './RouteOverlay';
import type { Waypoint } from './plan';

import type { PlannerGrid } from './plannerGrid';

interface Props {
  src: string;
  name: string;
  width: number;
  height: number;
  points: Waypoint[];
  radius: number;
  label?: string;
  grid?: Pick<PlannerGrid, 'shape' | 'cellsAcross'>;
  previewOnly?: boolean;
  onUndo: () => void;
  onAdd: (point: Point) => void;
  onMove: (id: string, point: Point) => void;
}

export function PlanMap({
  src,
  name,
  width,
  height,
  points,
  radius,
  label,
  grid,
  previewOnly,
  onAdd,
  onUndo,
  onMove,
}: Props) {
  const instructionsId = useId();
  const [zoom, setZoom] = useState(1);
  const [cursor, setCursor] = useState<Point | null>(null);
  function handleKeyDown(event: KeyboardEvent<SVGSVGElement>) {
    const point = cursor ?? points.at(-1) ?? { x: width / 2, y: height / 2 };
    const step =
      (event.shiftKey ? 10 : 1) / (event.currentTarget.getScreenCTM()?.a || 1);
    const offsets: Record<string, [number, number]> = {
      ArrowLeft: [-step, 0],
      ArrowRight: [step, 0],
      ArrowUp: [0, -step],
      ArrowDown: [0, step],
    };
    if (event.key === 'Enter') {
      event.preventDefault();
      onAdd(point);
      setCursor(point);
    } else if (offsets[event.key]) {
      event.preventDefault();
      const [dx, dy] = offsets[event.key];
      setCursor({
        x: Math.min(width, Math.max(0, point.x + dx)),
        y: Math.min(height, Math.max(0, point.y + dy)),
      });
    }
  }
  const gesture = useRef<{
    id?: string;
    pointer: number;
    x: number;
    y: number;
    moved: boolean;
  } | null>(null);
  function position(e: PointerEvent<SVGSVGElement>) {
    const matrix = e.currentTarget.getScreenCTM();
    if (!matrix) return null;
    const { x, y } = new DOMPoint(e.clientX, e.clientY).matrixTransform(
      matrix.inverse()
    );
    return { x, y };
  }
  function handleDown(e: PointerEvent<SVGSVGElement>) {
    if (!e.isPrimary || e.button !== 0) return;
    const id =
      (e.target as Element)
        .closest('[data-waypoint]')
        ?.getAttribute('data-waypoint') ?? undefined;
    gesture.current = {
      id,
      pointer: e.pointerId,
      x: e.clientX,
      y: e.clientY,
      moved: false,
    };
    if (id) e.currentTarget.setPointerCapture(e.pointerId);
  }
  function handleMove(e: PointerEvent<SVGSVGElement>) {
    const drag = gesture.current;
    if (!drag?.id || drag.pointer !== e.pointerId) return;
    if (!drag.moved && Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < 4)
      return;
    drag.moved = true;
    const p = position(e);
    if (p)
      onMove(drag.id, {
        x: Math.max(0, Math.min(width, p.x)),
        y: Math.max(0, Math.min(height, p.y)),
      });
  }
  function handleUp(e: PointerEvent<SVGSVGElement>) {
    const drag = gesture.current;
    if (drag?.pointer !== e.pointerId) return;
    gesture.current = null;
    if (drag.moved || Math.hypot(e.clientX - drag.x, e.clientY - drag.y) > 6)
      return;
    const existing = points.find(point => point.id === drag.id);
    let p = position(e);
    const scale = e.currentTarget.getScreenCTM()?.a;
    if (
      p &&
      existing &&
      scale &&
      Math.hypot(existing.x - p.x, existing.y - p.y) * scale <= 5.5
    ) {
      if (existing.id === points.at(-1)?.id) return;
      p = existing;
    }
    if (p && p.x >= 0 && p.y >= 0 && p.x <= width && p.y <= height) onAdd(p);
  }
  return (
    <>
      <div className="bg-surface-inset min-h-40 flex-1 overflow-auto">
        <svg
          viewBox={`0 0 ${width} ${height}`}
          style={{ width: zoom * 100 + '%', height: zoom * 100 + '%' }}
          className="block select-none"
          tabIndex={previewOnly ? undefined : 0}
          role="img"
          aria-label={name}
          aria-describedby={previewOnly ? undefined : instructionsId}
          onKeyDown={previewOnly ? undefined : handleKeyDown}
          onBlur={() => setCursor(null)}
          onPointerDown={previewOnly ? undefined : handleDown}
          onPointerMove={handleMove}
          onPointerUp={handleUp}
          onPointerCancel={() => {
            gesture.current = null;
          }}
        >
          <desc id={instructionsId}>
            Use the arrow keys to position a point. Hold Shift for larger steps.
            Press Enter to place it.
          </desc>
          <image href={src} width={width} height={height} />
          <svg width={width} height={height} overflow="hidden">
            <RouteOverlay
              grid={grid}
              points={points}
              radius={radius}
              label={label}
              width={width}
              height={height}
            />
          </svg>
          {cursor && !previewOnly && (
            <circle
              cx={cursor.x}
              cy={cursor.y}
              r={0.01}
              vectorEffect="non-scaling-stroke"
              fill="none"
              stroke="var(--brass-fill)"
              strokeWidth={16}
              strokeOpacity={0.8}
              pointerEvents="none"
            />
          )}
        </svg>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        {!previewOnly && (
          <UndoPointButton disabled={!points.length} onUndo={onUndo} />
        )}
        <Button
          size="sm"
          disabled={zoom <= 1}
          onClick={() => setZoom(zoom / 2)}
        >
          Zoom out
        </Button>
        <Button
          size="sm"
          disabled={zoom >= 8}
          onClick={() => setZoom(zoom * 2)}
        >
          Zoom in
        </Button>
      </div>
    </>
  );
}
