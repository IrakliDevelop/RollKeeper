import { useState } from 'react';
import {
  gridScale,
  isPlannerGrid,
  type GridDraft,
  type PlannerGrid,
} from './plannerGrid';
import type { RoutePlan } from './plan';

export function useGridCalibration(plan: RoutePlan, width: number | undefined) {
  const [draft, setDraft] = useState<GridDraft>();
  const scale =
    width && isPlannerGrid(draft) ? gridScale(draft, width) : undefined;
  const validScale =
    scale && Number.isFinite(scale) && scale > 0 ? scale : undefined;

  function open() {
    if (!width) return;
    const cellsAcross = 24;
    setDraft(
      plan.grid ?? {
        shape: 'square',
        cellsAcross,
        visible: true,
        feetPerCell:
          plan.feetPerPixel === undefined
            ? undefined
            : Number(
                ((plan.feetPerPixel * width) / cellsAcross).toPrecision(5)
              ),
      }
    );
  }

  function apply(commit: (grid: PlannerGrid, feetPerPixel: number) => void) {
    if (!isPlannerGrid(draft) || !validScale) return;
    commit(draft, validScale);
    setDraft(undefined);
  }
  return { draft, setDraft, open, apply, scale: validScale };
}
