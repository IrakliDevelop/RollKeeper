import { useSyncExternalStore } from 'react';

import { useDmStore } from '@/store/dmStore';

const subscribe = (onChange: () => void) =>
  useDmStore.persist.onFinishHydration(onChange);
const getSnapshot = () => useDmStore.persist.hasHydrated();
const getServerSnapshot = () => false;

/**
 * True once the DM store has loaded its saved state. Before that the store
 * holds a freshly generated dmId and an empty campaign list, so nothing that
 * writes to the server as the DM may run.
 */
export function useDmStoreHydrated(): boolean {
  return useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
}
