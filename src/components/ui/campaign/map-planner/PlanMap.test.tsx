import { fireEvent, render, screen } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { PlanMap } from './PlanMap';

vi.mock('./useOverlayViewport', () => ({
  useOverlayViewport: () => ({
    ref: null,
    unitsPerPixel: 1,
    right: 400,
    top: 0,
  }),
}));

it('places a close bend on a tap inside the larger waypoint drag target', () => {
  const onAdd = vi.fn();
  const { container } = render(
    <PlanMap
      src="/town.jpg"
      name="Town"
      width={400}
      height={200}
      points={[{ id: 'turn', x: 100, y: 50 }]}
      radius={0}
      label="50 ft"
      onAdd={onAdd}
      onUndo={vi.fn()}
      onMove={vi.fn()}
    />
  );
  const board = screen.getByRole('img', { name: 'Town' });
  const hit = container.querySelector(
    '[data-waypoint="turn"] circle:last-child'
  )!;
  Object.defineProperty(board, 'getScreenCTM', {
    value: () => ({ a: 1, inverse: () => ({}) }),
  });
  vi.stubGlobal(
    'DOMPoint',
    class {
      constructor(
        public x: number,
        public y: number
      ) {}
      matrixTransform() {
        return this;
      }
    }
  );
  try {
    for (const type of ['pointerdown', 'pointerup']) {
      const event = new MouseEvent(type, {
        bubbles: true,
        clientX: 112,
        clientY: 50,
        button: 0,
      });
      Object.assign(event, { isPrimary: true, pointerId: 1 });
      if (type === 'pointerdown')
        Object.defineProperty(board, 'setPointerCapture', { value: () => {} });
      fireEvent(hit, event);
    }
    expect(onAdd).toHaveBeenCalledWith({ x: 112, y: 50 });
  } finally {
    vi.unstubAllGlobals();
  }
});
