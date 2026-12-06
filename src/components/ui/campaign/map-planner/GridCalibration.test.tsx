import {
  act,
  fireEvent,
  render,
  renderHook,
  screen,
} from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { GridScaleControls } from './GridScaleControls';
import { useGridCalibration } from './useGridCalibration';
import { loadPlan, routeFeet, type RoutePlan } from './plan';
import { cellWidth, gridScale, type PlannerGrid } from './plannerGrid';

const grid: PlannerGrid = {
  shape: 'square',
  cellsAcross: 32,
  feetPerCell: 250,
  visible: false,
};
const saved: RoutePlan = {
  grid,
  feetPerPixel: 2,
  points: [{ id: 'gate', x: 1, y: 2 }],
  radius: 1000,
};
const key = 'map-route-test-grid';
afterEach(() => localStorage.removeItem(key));

it.each(['square', 'hex'] as const)(
  'uses one center spacing as one %s cell',
  shape => {
    const width = 3900,
      spacing = cellWidth(width, 32);
    const scale = gridScale({ ...grid, shape }, width);
    const neighbor =
      shape === 'square'
        ? { x: spacing, y: 0 }
        : { x: spacing / 2, y: (spacing * Math.sqrt(3)) / 2 };
    expect(routeFeet([{ x: 0, y: 0 }, neighbor], scale)).toBeCloseTo(250);
    expect(1000 / scale).toBeCloseTo(4 * spacing);
  }
);

it('previews resizing and changing shape without changing the saved grid until applied', () => {
  const { result } = renderHook(() => useGridCalibration(saved, 4000));
  act(() => result.current.open());
  act(() =>
    result.current.setDraft({
      ...grid,
      shape: 'hex',
      cellsAcross: 16,
      feetPerCell: 125,
    })
  );
  expect(result.current.scale).toBe(0.5);
  act(() => result.current.setDraft(undefined));
  act(() => result.current.open());
  expect(result.current.draft).toEqual(grid);
  const commit = vi.fn();
  act(() => result.current.apply(commit));
  expect(commit).toHaveBeenCalledWith(grid, 2);
  expect(result.current.draft).toBeUndefined();
});

it('requires a positive distance to apply a new grid', () => {
  const { result } = renderHook(() => useGridCalibration({ points: [] }, 3900));
  act(() => result.current.open());
  expect(result.current.scale).toBeUndefined();
  act(() => result.current.setDraft({ ...grid, feetPerCell: 0 }));
  const commit = vi.fn();
  act(() => result.current.apply(commit));
  expect(commit).not.toHaveBeenCalled();
});

it('keeps the route and its scale when restoring a draft with a damaged grid', () => {
  localStorage.setItem(key, JSON.stringify(saved));
  expect(loadPlan(key)).toEqual(saved);
  localStorage.setItem(
    key,
    JSON.stringify({ ...saved, grid: { ...grid, cellsAcross: -1 } })
  );
  expect(loadPlan(key)).toEqual({ ...saved, grid: undefined });
});

it('updates the grid preview from the labeled cell controls', () => {
  const onChange = vi.fn();
  render(
    <GridScaleControls
      grid={grid}
      onChange={onChange}
      canApply
      onApply={vi.fn()}
      onCancel={vi.fn()}
    />
  );
  fireEvent.change(screen.getByRole('slider', { name: 'Cells across' }), {
    target: { value: '40' },
  });
  expect(onChange).toHaveBeenLastCalledWith({ ...grid, cellsAcross: 40 });
  fireEvent.change(screen.getByRole('textbox', { name: 'Feet per cell' }), {
    target: { value: '100' },
  });
  expect(onChange).toHaveBeenLastCalledWith({ ...grid, feetPerCell: 100 });
});
