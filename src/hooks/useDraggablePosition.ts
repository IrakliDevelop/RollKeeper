import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
} from 'react';

export interface DragPoint {
  x: number;
  y: number;
}

interface Size {
  w: number;
  h: number;
}

/**
 * Keeps a `size` box whose top-left is `point` inside a `bounds` viewport,
 * `margin` px from every edge. When the box is larger than the room left,
 * the top-left edge wins. Pure — exported for unit testing.
 */
export function clampPoint(
  point: DragPoint,
  size: Size,
  bounds: Size,
  margin = 8
): DragPoint {
  const maxX = Math.max(margin, bounds.w - size.w - margin);
  const maxY = Math.max(margin, bounds.h - size.h - margin);
  return {
    x: Math.round(Math.min(Math.max(point.x, margin), maxX)),
    y: Math.round(Math.min(Math.max(point.y, margin), maxY)),
  };
}

function readStored(storageKey: string): DragPoint | null {
  try {
    const raw = localStorage.getItem(storageKey);
    if (raw === null) return null;
    const parsed: unknown = JSON.parse(raw);
    if (
      parsed &&
      typeof parsed === 'object' &&
      Number.isFinite((parsed as DragPoint).x) &&
      Number.isFinite((parsed as DragPoint).y)
    )
      return { x: (parsed as DragPoint).x, y: (parsed as DragPoint).y };
  } catch {
    // Ignore unreadable or blocked storage.
  }
  return null;
}

function writeStored(storageKey: string, point: DragPoint | null) {
  try {
    if (point) localStorage.setItem(storageKey, JSON.stringify(point));
    else localStorage.removeItem(storageKey);
  } catch {
    // Ignore blocked storage; the position just won't survive a reload.
  }
}

interface DraggablePosition<T extends HTMLElement> {
  /** Top-left in viewport px, or null for the component's default placement. */
  position: DragPoint | null;
  containerRef: React.RefObject<T | null>;
  startDrag: (e: ReactPointerEvent) => void;
  /** Moves by a keyboard step (arrow keys on the handle). */
  nudge: (dx: number, dy: number) => void;
  /** Forgets the saved position and returns to the default placement. */
  reset: () => void;
}

/**
 * Free drag positioning for a `position: fixed` panel, saved to localStorage
 * per device. `position` stays null until a saved value loads or the user
 * moves the panel, so the consumer keeps its docked default until then. The
 * panel is kept on screen while dragging and when the window shrinks.
 */
export function useDraggablePosition<T extends HTMLElement = HTMLDivElement>(
  storageKey: string
): DraggablePosition<T> {
  const [position, setPosition] = useState<DragPoint | null>(null);
  const containerRef = useRef<T | null>(null);
  const dragRef = useRef<{ dx: number; dy: number } | null>(null);
  const latest = useRef<DragPoint | null>(null);

  const clampToWindow = useCallback((point: DragPoint): DragPoint => {
    const rect = containerRef.current?.getBoundingClientRect();
    return clampPoint(
      point,
      { w: rect?.width ?? 0, h: rect?.height ?? 0 },
      { w: window.innerWidth, h: window.innerHeight }
    );
  }, []);

  const apply = useCallback((next: DragPoint | null) => {
    latest.current = next;
    setPosition(next);
  }, []);

  useEffect(() => {
    const stored = readStored(storageKey);
    // The window may be smaller than when the spot was saved.
    if (stored) apply(clampToWindow(stored));
  }, [storageKey, apply, clampToWindow]);

  useEffect(() => {
    const handleResize = () => {
      if (latest.current) apply(clampToWindow(latest.current));
    };
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, [apply, clampToWindow]);

  const handlePointerMove = useCallback(
    (e: PointerEvent) => {
      if (!dragRef.current) return;
      // No button held: the release never reached us (lost focus, a gesture
      // the OS took over). End the drag instead of following the pointer.
      if (e.buttons === 0) {
        dragRef.current = null;
        writeStored(storageKey, latest.current);
        return;
      }
      apply(
        clampToWindow({
          x: e.clientX - dragRef.current.dx,
          y: e.clientY - dragRef.current.dy,
        })
      );
    },
    [apply, clampToWindow, storageKey]
  );

  const handlePointerUp = useCallback(() => {
    dragRef.current = null;
    document.removeEventListener('pointermove', handlePointerMove);
    document.removeEventListener('pointerup', handlePointerUp);
    document.removeEventListener('pointercancel', handlePointerUp);
    writeStored(storageKey, latest.current);
  }, [handlePointerMove, storageKey]);

  const startDrag = useCallback(
    (e: ReactPointerEvent) => {
      if (e.button !== 0) return;
      e.preventDefault();
      const target = e.currentTarget as Element;
      target.setPointerCapture?.(e.pointerId);
      const rect = containerRef.current?.getBoundingClientRect();
      dragRef.current = {
        dx: e.clientX - (rect?.left ?? 0),
        dy: e.clientY - (rect?.top ?? 0),
      };
      document.addEventListener('pointermove', handlePointerMove);
      document.addEventListener('pointerup', handlePointerUp);
      document.addEventListener('pointercancel', handlePointerUp);
    },
    [handlePointerMove, handlePointerUp]
  );

  const nudge = useCallback(
    (dx: number, dy: number) => {
      const rect = containerRef.current?.getBoundingClientRect();
      const from = latest.current ?? { x: rect?.left ?? 0, y: rect?.top ?? 0 };
      const next = clampToWindow({ x: from.x + dx, y: from.y + dy });
      apply(next);
      writeStored(storageKey, next);
    },
    [apply, clampToWindow, storageKey]
  );

  const reset = useCallback(() => {
    dragRef.current = null;
    apply(null);
    writeStored(storageKey, null);
  }, [apply, storageKey]);

  useEffect(
    () => () => {
      document.removeEventListener('pointermove', handlePointerMove);
      document.removeEventListener('pointerup', handlePointerUp);
      document.removeEventListener('pointercancel', handlePointerUp);
    },
    [handlePointerMove, handlePointerUp]
  );

  return { position, containerRef, startDrag, nudge, reset };
}
