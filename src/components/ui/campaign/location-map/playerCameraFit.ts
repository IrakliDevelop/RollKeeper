import { getElementBounds, type Bounds, type Viewport } from '@fieldnotes/core';

const DEFAULT_PADDING = 60;

function union(a: Bounds, b: Bounds): Bounds {
  const x = Math.min(a.x, b.x);
  const y = Math.min(a.y, b.y);
  return {
    x,
    y,
    w: Math.max(a.x + a.w, b.x + b.w) - x,
    h: Math.max(a.y + a.h, b.y + b.h) - y,
  };
}

/**
 * Frames the player's first view of a battle map.
 *
 * The relay withholds every element fully under fog, so on a covered map a
 * player may hold nothing but their own token — fitting the received content
 * alone would zoom right into it. The fog bounds span the map, so when the
 * map has fog the camera frames those bounds plus any visible content that
 * lies outside them. Without fog it fits the content, as before.
 */
export function fitPlayerCamera(
  vp: Viewport,
  fogBounds: Bounds | null,
  padding = DEFAULT_PADDING
): void {
  if (!fogBounds) {
    vp.fitToContent(padding);
    return;
  }
  const { w, h } = vp.getCanvasSize();
  if (w === 0 || h === 0) return;
  let box = fogBounds;
  for (const element of vp.store.getAll()) {
    if (!vp.layerManager.isLayerVisible(element.layerId)) continue;
    const bounds = getElementBounds(element);
    if (bounds) box = union(box, bounds);
  }
  vp.camera.fitToContent(box, w, h, padding);
}
