import type { ElementChangeMeta, SelectTool, Viewport } from '@fieldnotes/core';

/** Keep live store events flowing, but persist a drag as one edit. */
export function attachMapPersistence(viewport: Viewport, save: () => void) {
  let dragging = false;
  let dirty = false;
  function flush() {
    if (!dirty) return;
    dirty = false;
    save();
  }
  function changed(_data: unknown, meta?: ElementChangeMeta) {
    if (meta?.origin !== undefined && meta.origin !== 'local') return;
    dirty = true;
    if (!dragging) flush();
  }
  function finish() {
    // Later observers commit movement records inside the same gesture.
    // Wait for them before taking the snapshot.
    queueMicrotask(() => {
      dragging = false;
      flush();
    });
  }
  const select = viewport.toolManager.getTool<SelectTool>('select');
  const detach = select?.addDragObserver({
    onDragStart: () => {
      dragging = true;
    },
    onDragEnd: finish,
    onDragCancel: finish,
  });
  const subscriptions = [
    viewport.store.on('add', changed),
    viewport.store.on('remove', changed),
    viewport.store.on('update', changed),
  ];
  window.addEventListener('pagehide', flush);
  return () => {
    window.removeEventListener('pagehide', flush);
    detach?.();
    subscriptions.forEach(stop => stop());
    flush();
  };
}
