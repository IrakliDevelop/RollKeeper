'use client';

// Rendered by the root layout so that every persisted store is created on
// every route, before the page renders: each one hydrates from localStorage
// in this order, and their cross-tab listeners are installed everywhere.
// Pinned by rootStoreLoading.test.ts.
import '@/store/battleMapStore';
import '@/store/calendarStore';
import '@/store/characterStore';
import '@/store/combatLogStore';
import '@/store/dmStore';
import '@/store/encounterStore';
import '@/store/locationStore';
import '@/store/magicItemLibraryStore';
import '@/store/npcStore';
import '@/store/playerStore';

export function PersistedStores(): null {
  return null;
}
