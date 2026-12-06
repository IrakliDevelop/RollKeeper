import { act, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { loadPlan } from './plan';
import { useRouteDraft } from './useRouteDraft';

const key = 'map-route-test-two-tabs';
const first = { id: 'gate', x: 1, y: 2 };
const second = { id: 'square', x: 20, y: 3 };

afterEach(() => {
  vi.restoreAllMocks();
  localStorage.removeItem(key);
});

describe('concurrent route edits', () => {
  it('applies a stale editor’s radius change to the latest saved waypoints', () => {
    localStorage.setItem(
      key,
      JSON.stringify({ feetPerPixel: 5, points: [first] })
    );
    const tabA = renderHook(() => useRouteDraft(key));
    const tabB = renderHook(() => useRouteDraft(key));
    act(() =>
      tabA.result.current.editPlan(draft => ({
        ...draft,
        points: [...draft.points, second],
      }))
    );
    act(() =>
      tabB.result.current.editPlan(draft => ({ ...draft, radius: 750 }))
    );
    expect(loadPlan(key)).toEqual({
      feetPerPixel: 5,
      points: [first, second],
      radius: 750,
    });
    act(() => window.dispatchEvent(new StorageEvent('storage', { key })));
    expect(tabA.result.current.plan).toEqual(tabB.result.current.plan);
  });
  it('replays unsaved edits over newer stored changes when storage recovers', () => {
    localStorage.setItem(
      key,
      JSON.stringify({ feetPerPixel: 5, points: [first] })
    );
    const { result } = renderHook(() => useRouteDraft(key));
    vi.spyOn(Storage.prototype, 'setItem').mockImplementationOnce(() => {
      throw new Error('quota');
    });
    act(() =>
      result.current.editPlan(draft => ({
        ...draft,
        points: [...draft.points, second],
      }))
    );
    expect(result.current.saveError).toBe(true);
    localStorage.setItem(
      key,
      JSON.stringify({ feetPerPixel: 7, points: [first] })
    );
    act(() => result.current.editPlan(draft => ({ ...draft, radius: 1000 })));
    expect(result.current.saveError).toBe(false);
    expect(loadPlan(key)).toEqual({
      feetPerPixel: 7,
      points: [first, second],
      radius: 1000,
    });
  });
});
