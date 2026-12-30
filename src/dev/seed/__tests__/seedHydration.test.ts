import {
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest';

import { buildSeedBundle, type SeedBundle } from '../bundle';
import { SEED_STORE_KEYS } from '../constants';
import { loadSeedSources } from '../server/loadSources';

/**
 * Loads the seed into localStorage, imports each persisted store fresh (so it
 * hydrates at creation, as on a page load) and checks that the hydrated state
 * holds exactly the seeded data: nothing dropped by a migrate or merge.
 */

let bundle: SeedBundle;

beforeAll(async () => {
  bundle = buildSeedBundle(await loadSeedSources());
}, 60_000);

function seededState(key: string): Record<string, unknown> {
  return (JSON.parse(bundle.entries[key]) as { state: Record<string, unknown> })
    .state;
}

/** JSON round trip: Dates become strings, undefined fields disappear. */
function plain(value: unknown): unknown {
  return JSON.parse(JSON.stringify(value));
}

interface HydrationCase {
  name: string;
  key: string;
  fields: string[];
  load: () => Promise<{ getState: () => object }>;
}

const CASES: HydrationCase[] = [
  {
    name: 'playerStore',
    key: SEED_STORE_KEYS.player,
    fields: ['characters', 'activeCharacterId', 'settings'],
    load: async () => (await import('@/store/playerStore')).usePlayerStore,
  },
  {
    name: 'dmStore',
    key: SEED_STORE_KEYS.dm,
    fields: ['dmId', 'campaigns'],
    load: async () => (await import('@/store/dmStore')).useDmStore,
  },
  {
    name: 'npcStore',
    key: SEED_STORE_KEYS.npc,
    fields: ['npcsByCampaign'],
    load: async () => (await import('@/store/npcStore')).useNPCStore,
  },
  {
    name: 'encounterStore',
    key: SEED_STORE_KEYS.encounter,
    fields: ['encounters', 'activeEncounterId', 'combatConfig'],
    load: async () =>
      (await import('@/store/encounterStore')).useEncounterStore,
  },
  {
    name: 'battleMapStore',
    key: SEED_STORE_KEYS.battleMap,
    fields: ['battleMaps'],
    load: async () =>
      (await import('@/store/battleMapStore')).useBattleMapStore,
  },
  {
    name: 'locationStore',
    key: SEED_STORE_KEYS.location,
    fields: ['locations'],
    load: async () => (await import('@/store/locationStore')).useLocationStore,
  },
  {
    name: 'calendarStore',
    key: SEED_STORE_KEYS.calendar,
    fields: ['calendars'],
    load: async () => (await import('@/store/calendarStore')).useCalendarStore,
  },
  {
    name: 'combatLogStore',
    key: SEED_STORE_KEYS.combatLog,
    fields: ['encounters', 'activeArchiveId'],
    load: async () =>
      (await import('@/store/combatLogStore')).useCombatLogStore,
  },
  {
    name: 'magicItemLibraryStore',
    key: SEED_STORE_KEYS.magicItems,
    fields: ['itemsByCampaign'],
    load: async () =>
      (await import('@/store/magicItemLibraryStore')).useMagicItemLibraryStore,
  },
];

describe('seed entries hydrate every store without loss', () => {
  beforeEach(() => {
    vi.resetModules();
    localStorage.clear();
    for (const [key, value] of Object.entries(bundle.entries)) {
      localStorage.setItem(key, value);
    }
  });

  afterEach(() => {
    localStorage.clear();
  });

  it.each(CASES)('$name', async ({ key, fields, load }) => {
    const store = await load();
    const state = store.getState() as Record<string, unknown>;
    const seeded = seededState(key);
    for (const field of fields) {
      expect(plain(state[field]), field).toEqual(seeded[field]);
    }
    // Already current: hydration has nothing to migrate and writes nothing.
    expect(localStorage.getItem(key)).toBe(bundle.entries[key]);
  });
});
