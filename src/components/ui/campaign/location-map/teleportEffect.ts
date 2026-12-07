import type { Point, Viewport } from '@fieldnotes/core';
import type { FogManager, MovementTracker } from '@fieldnotes/vtt';
import { teleportClip } from './teleportClip';
import { createClipRunner } from './clipRunner';

/** The movement kind the battle map's Teleport button starts. */
export const TELEPORT_KIND_ID = 'teleport';

/** Used when the page has no `--lapis-text` (tests, SSR). */
const FALLBACK_COLOR = '#3e5a9e';

/** Handle on a viewport's teleport effect. */
export interface TeleportEffects {
  active(): number;
  dispose(): void;
}

/** The magic role colour the app applied, read when a clip starts. */
function lapisColor(): string {
  if (typeof document === 'undefined') return FALLBACK_COLOR;
  const value = getComputedStyle(document.documentElement)
    .getPropertyValue('--lapis-text')
    .trim();
  return value || FALLBACK_COLOR;
}

/**
 * Plays the teleport clip on this viewport after each successful placement of
 * `kindId`. Local only: nothing is sent to other viewers. Ported from the
 * Field Notes demo (`demo/animations/effects.ts`, vtt 0.21.0 placement travel).
 */
export function connectTeleportEffect(deps: {
  viewport: Viewport;
  movement: MovementTracker;
  fog?: FogManager;
  kindId: string;
}): TeleportEffects {
  const { viewport, movement, fog, kindId } = deps;
  const media =
    typeof matchMedia === 'function'
      ? matchMedia('(prefers-reduced-motion: reduce)')
      : null;
  // Any player fog view skips the effect, so no concealed position can show.
  const fogAllows = () =>
    !fog || fog.getViewMode() !== 'player' || fog.getState() === null;
  const runner = createClipRunner(viewport, {
    now: () => performance.now(),
    enabled: () => !(media?.matches ?? false) && fogAllows(),
  });
  const playing = new Map<string, { to: Point; cancel: () => void }>();

  const cancel = (id: string) => {
    playing.get(id)?.cancel();
    playing.delete(id);
  };
  const clear = () => {
    playing.clear();
    runner.clear();
  };

  const disposers = [
    movement.onPlacementEnd(result => {
      const { travel } = result;
      if (!result.placed || result.kind.id !== kindId || !travel) return;
      const { from, to } = travel;
      if (from.x === to.x && from.y === to.y) return;
      const token = viewport.store.getById(result.elementId);
      const size = token && 'size' in token ? token.size : undefined;
      if (!size) return;
      if (runner.active() === 0) playing.clear();
      const stop = runner.play(
        teleportClip(from, to, size.w / 2, lapisColor()),
        result.elementId
      );
      playing.set(result.elementId, { to, cancel: stop });
    }),
    viewport.store.on('update', ({ current }) => {
      const entry = playing.get(current.id);
      const size = 'size' in current ? current.size : undefined;
      if (!entry || !size) return;
      const cx = current.position.x + size.w / 2;
      const cy = current.position.y + size.h / 2;
      if (cx !== entry.to.x || cy !== entry.to.y) cancel(current.id);
    }),
    viewport.store.on('remove', element => cancel(element.id)),
    viewport.store.on('clear', clear),
    viewport.store.on('batch', clear),
  ];
  if (fog) disposers.push(fog.on('change', clear), fog.on('view', clear));
  if (media) {
    media.addEventListener('change', clear);
    disposers.push(() => media.removeEventListener('change', clear));
  }

  let disposed = false;
  return {
    active: () => runner.active(),
    dispose() {
      if (disposed) return;
      disposed = true;
      for (const dispose of disposers) dispose();
      runner.dispose();
      playing.clear();
    },
  };
}
