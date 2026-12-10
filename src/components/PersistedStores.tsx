'use client';

// Rendered by the root layout so that every persisted store is created on
// every route, before the page renders: each one hydrates from localStorage
// in this order, and their cross-tab listeners are installed everywhere.
// Pinned by rootStoreLoading.test.ts.
import { useEffect } from 'react';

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
import { startCharacterEnvelopeLifecycle } from '@/store/characterEnvelopeLifecycle';

export function PersistedStores(): null {
  // Client only, after the stores above have hydrated.
  useEffect(() => startCharacterEnvelopeLifecycle(), []);
  return null;
}
