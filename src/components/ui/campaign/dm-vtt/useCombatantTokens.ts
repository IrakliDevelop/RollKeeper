import { useEffect, useState } from 'react';

import { isCombatantToken } from './combatantToken';

import type { ElementStore } from '@fieldnotes/core';

/** entityId → element ids for every combatant token currently in the store. */
export function combatantTokenIndex(
  store: Pick<ElementStore, 'getAll'>
): Map<string, string[]> {
  const index = new Map<string, string[]>();
  for (const el of store.getAll()) {
    if (!isCombatantToken(el)) continue;
    const ids = index.get(el.entityId) ?? [];
    ids.push(el.id);
    index.set(el.entityId, ids);
  }
  return index;
}

/**
 * Live placed-state index. Recomputes on membership changes only
 * including a DM adopting a player token in place. Drags keep the same index.
 */
export function useCombatantTokens(
  store: ElementStore | null
): Map<string, string[]> {
  const [snapshot, setSnapshot] = useState(() => ({
    store,
    index: store ? combatantTokenIndex(store) : new Map<string, string[]>(),
  }));

  useEffect(() => {
    if (!store) {
      setSnapshot({ store, index: new Map() });
      return;
    }
    const recompute = () =>
      setSnapshot({ store, index: combatantTokenIndex(store) });
    recompute();
    const unsubs = [
      store.on('add', recompute),
      store.on('remove', recompute),
      store.on('clear', recompute),
      store.on('batch', recompute),
      store.on('update', ({ previous, current }) => {
        const before = isCombatantToken(previous) ? previous.entityId : null;
        const after = isCombatantToken(current) ? current.entityId : null;
        if (before !== after) recompute();
      }),
    ];
    return () => unsubs.forEach(u => u());
  }, [store]);

  if (snapshot.store === store) return snapshot.index;
  return store ? combatantTokenIndex(store) : new Map();
}

/** The entity behind the first combatant token in a selection, if any. */
export function selectedEntityId(
  selectedIds: readonly string[],
  store: Pick<ElementStore, 'getById'>
): string | null {
  for (const id of selectedIds) {
    const el = store.getById(id);
    if (el && isCombatantToken(el)) return el.entityId;
  }
  return null;
}
