import type { Point } from '@fieldnotes/core';
import { pathDistanceCells } from '@fieldnotes/vtt';

import { isPlannerGrid, type PlannerGrid } from './plannerGrid';

export interface Waypoint extends Point {
  id: string;
}

export interface RoutePlan {
  feetPerPixel?: number;
  radius?: number;
  grid?: PlannerGrid;
  points: Waypoint[];
}

export function routeFeet(points: Point[], feetPerPixel: number) {
  return pathDistanceCells(points, { gridSize: 1 }).total * feetPerPixel;
}

export function loadPlan(key: string): RoutePlan {
  try {
    const raw = localStorage.getItem(key);
    if (raw) {
      const plan = JSON.parse(raw) as RoutePlan;
      if (
        Number.isFinite(plan.feetPerPixel) &&
        Number(plan.feetPerPixel) > 0 &&
        (plan.radius === undefined ||
          (Number.isFinite(plan.radius) && plan.radius >= 0)) &&
        Array.isArray(plan.points) &&
        plan.points.every(
          p =>
            typeof p.id === 'string' &&
            Number.isFinite(p.x) &&
            Number.isFinite(p.y)
        )
      )
        return plan.grid === undefined || isPlannerGrid(plan.grid)
          ? plan
          : { ...plan, grid: undefined };
    }
  } catch {
    // A blocked store or unreadable draft should still allow measuring.
  }
  return { points: [] };
}
