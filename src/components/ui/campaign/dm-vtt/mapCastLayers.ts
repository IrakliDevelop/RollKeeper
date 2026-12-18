import { playerLayerId } from '@/components/ui/campaign/location-map/playerLayer';
import { isCombatantToken } from './combatantToken';

import type {
  CanvasElement,
  ElementChangeMeta,
  Layer,
  Viewport,
} from '@fieldnotes/core';

/** Teach all viewers where to draw party tokens before their owners join. */
export function publishMapCastLayers(
  viewport: Viewport,
  publish: (layer: Layer) => void
): () => void {
  const published = new Set<string>();
  const onCastToken = (element: CanvasElement, meta?: ElementChangeMeta) => {
    if (meta?.origin === 'remote' || !isCombatantToken(element)) return;
    if (!element.characterId || published.has(element.layerId)) return;
    if (element.layerId !== playerLayerId(element.characterId)) return;
    const layer = viewport.layerManager.getLayer(element.layerId);
    if (!layer) return;
    published.add(layer.id);
    publish(layer);
  };
  viewport.store.getAll().forEach(element => onCastToken(element));
  const onAdd = viewport.store.on('add', onCastToken);
  const onUpdate = viewport.store.on('update', ({ current }, meta) =>
    onCastToken(current, meta)
  );
  return () => {
    onAdd();
    onUpdate();
  };
}
