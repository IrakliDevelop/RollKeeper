import { useCallback, useEffect, useRef, useState } from 'react';

import type { Point, Tool, Viewport } from '@fieldnotes/core';

const CAST_TOOL = 'map-cast';

interface PendingCast {
  name: string;
  place: (point: Point) => void;
}

/** One canvas click commits the pending party or creature placement. */
export function useMapCastClick(viewport: Viewport | null) {
  const pendingRef = useRef<PendingCast | null>(null);
  const [pendingName, setPendingName] = useState<string | null>(null);

  const cancel = useCallback(() => {
    pendingRef.current = null;
    setPendingName(null);
    if (viewport?.toolManager.activeTool?.name === CAST_TOOL) {
      viewport.setTool('select');
    }
  }, [viewport]);

  useEffect(() => {
    if (!viewport) return;
    let press: Point | null = null;
    const tool: Tool = {
      name: CAST_TOOL,
      onActivate: ctx => ctx.setCursor?.('crosshair'),
      onDeactivate: ctx => {
        ctx.setCursor?.('default');
        pendingRef.current = null;
        setPendingName(null);
        press = null;
      },
      onPointerDown: state => {
        press = { x: state.x, y: state.y };
      },
      onPointerMove: () => {},
      onPointerCancel: () => {
        press = null;
      },
      onPointerUp: (state, ctx) => {
        const start = press;
        press = null;
        if (!start || Math.hypot(state.x - start.x, state.y - start.y) >= 8)
          return;
        const pending = pendingRef.current;
        cancel();
        pending?.place(ctx.camera.screenToWorld({ x: state.x, y: state.y }));
      },
    };
    const unregister = viewport.toolManager.register(tool);
    return () => {
      cancel();
      unregister();
    };
  }, [viewport, cancel]);

  useEffect(() => {
    if (!pendingName) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (
        event.key !== 'Escape' ||
        document.querySelector('[role="dialog"][data-state="open"]')
      )
        return;
      cancel();
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [pendingName, cancel]);

  const arm = (pending: PendingCast) => {
    if (!viewport) return;
    pendingRef.current = pending;
    setPendingName(pending.name);
    viewport.setTool(CAST_TOOL);
  };

  return { arm, cancel, pendingName };
}
