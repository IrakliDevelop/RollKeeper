import { describe, expect, it } from 'vitest';
import { loadPlan, routeFeet } from './plan';

describe('map route planning', () => {
  it('counts turns and retraced legs at the calibrated image scale', () => {
    const a = { x: 100, y: 100 };
    const b = { x: 160, y: 180 };
    const c = { x: 160, y: 220 };
    expect(routeFeet([a], 5)).toBe(0);
    expect(routeFeet([a, b, c, b, a], 5)).toBe(1400);
  });

  it('recovers from an invalid saved scale or waypoint', () => {
    const key = 'map-route-test';
    for (const plan of [
      { feetPerPixel: 0, points: [] },
      { feetPerPixel: 1, points: [null] },
    ]) {
      localStorage.setItem(key, JSON.stringify(plan));
      expect(loadPlan(key)).toEqual({ points: [] });
    }
    localStorage.removeItem(key);
  });
});
