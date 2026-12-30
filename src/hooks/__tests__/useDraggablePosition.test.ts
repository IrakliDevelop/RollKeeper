import { describe, it, expect } from 'vitest';

import { clampPoint } from '@/hooks/useDraggablePosition';

const BOUNDS = { w: 1000, h: 800 };
const SIZE = { w: 300, h: 50 };

describe('clampPoint', () => {
  it('keeps a point that already fits', () => {
    expect(clampPoint({ x: 200, y: 300 }, SIZE, BOUNDS)).toEqual({
      x: 200,
      y: 300,
    });
  });

  it('keeps the box inside every edge with a margin', () => {
    expect(clampPoint({ x: -50, y: -10 }, SIZE, BOUNDS)).toEqual({
      x: 8,
      y: 8,
    });
    expect(clampPoint({ x: 990, y: 790 }, SIZE, BOUNDS)).toEqual({
      x: 692,
      y: 742,
    });
  });

  it('pins a box larger than the window to the top-left margin', () => {
    expect(
      clampPoint({ x: 400, y: 400 }, { w: 2000, h: 2000 }, BOUNDS)
    ).toEqual({ x: 8, y: 8 });
  });
});
