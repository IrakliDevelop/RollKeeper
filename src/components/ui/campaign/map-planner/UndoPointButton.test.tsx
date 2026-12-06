import {
  cleanup,
  createEvent,
  fireEvent,
  render,
  screen,
} from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { UndoPointButton } from './UndoPointButton';

afterEach(cleanup);

function setup(disabled = false) {
  const onUndo = vi.fn();
  render(
    <>
      <button>Outside</button>
      <div role="dialog">
        <svg role="img" aria-label="Map" />
        <input aria-label="Radius" />
        <div contentEditable suppressContentEditableWarning>
          <span>Notes</span>
        </div>
        <button>Zoom in</button>
        <UndoPointButton onUndo={onUndo} disabled={disabled} />
      </div>
    </>
  );
  return onUndo;
}
function press(target: Element, options: KeyboardEventInit) {
  const e = createEvent.keyDown(target, { key: 'z', ...options });
  fireEvent(target, e);
  return e.defaultPrevented;
}
it('uses the same undo action from the map, the toolbar and the button', () => {
  const undo = setup();
  expect(press(screen.getByRole('img'), { ctrlKey: true })).toBe(true);
  expect(press(screen.getByText('Zoom in'), { metaKey: true })).toBe(true);
  fireEvent.click(screen.getByRole('button', { name: 'Undo last point' }));
  expect(undo).toHaveBeenCalledTimes(3);
});
it('leaves editing, redo and shortcuts outside the dialog alone', () => {
  const undo = setup();
  const map = screen.getByRole('img');
  for (const el of [
    screen.getByRole('textbox'),
    screen.getByText('Notes'),
    screen.getByText('Outside'),
  ])
    expect(press(el, { ctrlKey: true })).toBe(false);
  for (const mods of [
    {},
    { metaKey: true, shiftKey: true },
    { ctrlKey: true, altKey: true },
    { ctrlKey: true, metaKey: true },
    { ctrlKey: true, isComposing: true },
  ])
    expect(press(map, mods)).toBe(false);
  expect(press(map, { ctrlKey: true, repeat: true })).toBe(true);
  expect(undo).not.toHaveBeenCalled();
});
it('does not consume undo when there are no points', () => {
  const undo = setup(true);
  expect(press(screen.getByRole('img'), { metaKey: true })).toBe(false);
  expect(undo).not.toHaveBeenCalled();
});
