import { describe, expect, it, vi } from 'vitest';
import type { SelectDragObserver, Viewport } from '@fieldnotes/core';
import { attachMapPersistence } from '../mapPersistence';

function setup() {
  const handlers = new Map<
    string,
    (data: unknown, meta: { origin: string }) => void
  >();
  let observer: SelectDragObserver = {};
  const detach = vi.fn();
  const viewport = {
    store: {
      on(name: string, fn: (data: unknown, meta: { origin: string }) => void) {
        handlers.set(name, fn);
        return () => handlers.delete(name);
      },
    },
    toolManager: {
      getTool: () => ({
        addDragObserver(next: SelectDragObserver) {
          observer = next;
          return detach;
        },
      }),
    },
  } as unknown as Viewport;
  const save = vi.fn();
  const dispose = attachMapPersistence(viewport, save);
  const emit = (name: string, origin = 'local') =>
    handlers.get(name)?.({}, { origin });
  const drag = (event: 'onDragStart' | 'onDragEnd' | 'onDragCancel') =>
    observer[event]?.({} as never, {} as never);
  return { emit, drag, save, dispose, detach };
}

describe('DM map persistence', () => {
  it('saves one snapshot including the movement record from a later drag observer', async () => {
    const { drag, emit, save, dispose } = setup();
    drag('onDragStart');
    for (let i = 0; i < 100; i++) emit('update');
    drag('onDragEnd');
    emit('add');
    expect(save).not.toHaveBeenCalled();
    await Promise.resolve();
    expect(save).toHaveBeenCalledTimes(1);
    dispose();
  });
  it('saves restored positions on cancel and ignores external writes', async () => {
    const { drag, emit, save, dispose } = setup();
    emit('update', 'remote');
    emit('add', 'host');
    drag('onDragStart');
    emit('update');
    drag('onDragCancel');
    await Promise.resolve();
    expect(save).toHaveBeenCalledTimes(1);
    emit('remove');
    expect(save).toHaveBeenCalledTimes(2);
    dispose();
  });
  it('flushes pending edits on page hide or teardown and removes listeners', async () => {
    const { drag, emit, save, dispose, detach } = setup();
    drag('onDragStart');
    emit('update');
    window.dispatchEvent(new Event('pagehide'));
    expect(save).toHaveBeenCalledTimes(1);
    emit('update');
    drag('onDragEnd');
    dispose();
    emit('update');
    await Promise.resolve();
    expect(detach).toHaveBeenCalledOnce();
    expect(save).toHaveBeenCalledTimes(2);
  });
});
