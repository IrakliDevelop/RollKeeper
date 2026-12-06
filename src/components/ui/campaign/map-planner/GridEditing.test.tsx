import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { PlanEditor } from './PlanEditor';

vi.mock('./useOverlayViewport', () => ({
  useOverlayViewport: () => ({
    ref: null,
    unitsPerPixel: 2,
    right: 800,
    top: 0,
  }),
}));
afterEach(() => vi.unstubAllGlobals());
it('preserves the distance entered before previewing a grid and keeps line weight independent of density', async () => {
  vi.stubGlobal(
    'Image',
    class {
      naturalWidth = 800;
      naturalHeight = 400;
      onload?: () => void;
      set src(_value: string) {
        this.onload?.();
      }
    }
  );
  const view = render(
    <PlanEditor
      image={{ src: '/road.svg', name: 'Road', key: 'grid-test' }}
      scope="grid-test"
    />
  );
  fireEvent.change(
    await screen.findByRole('textbox', { name: 'Known distance' }),
    { target: { value: '0.5' } }
  );
  fireEvent.click(screen.getByRole('button', { name: 'Use a grid' }));
  const strokes = () =>
    Array.from(view.container.querySelectorAll('pattern path'), p =>
      p.getAttribute('stroke-width')
    );
  const before = strokes();
  expect(before.length).toBe(2);
  fireEvent.change(screen.getByRole('slider', { name: 'Cells across' }), {
    target: { value: '2' },
  });
  const after = strokes();
  fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
  expect(screen.getByRole('textbox', { name: 'Known distance' })).toHaveValue(
    '0.5'
  );
  expect(after).toEqual(before);
});
