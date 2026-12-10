import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { PLAYER_DATA_LEGACY } from './characterPersistedFormat.fixtures';
import {
  DM_DATA_LEGACY,
  MAGIC_ITEM_LIBRARY_LEGACY,
} from './dmPersistedFormat.fixtures';

/**
 * What five persisted stores do when the `version` stamped in storage differs
 * from the store's own `version` option: a later build bumped it, or an older
 * cached bundle (deploy rollback) reads data a newer build wrote.
 *
 * Each case seeds realistic saved state under the store's current version, a
 * lower one and a higher one, imports the store fresh (it hydrates at creation
 * from localStorage), and compares the hydrated data with the seed.
 */

interface StoreHandle {
  getState: () => object;
  persist: { getOptions: () => { version?: number; migrate?: unknown } };
}

interface MismatchCase {
  name: string;
  key: string;
  seed: Record<string, unknown>;
  /** The store's persist `version`; bumping it needs a real migration. */
  version: number;
  load: () => Promise<StoreHandle>;
}

function stateOf(raw: string): Record<string, unknown> {
  return (JSON.parse(raw) as { state: Record<string, unknown> }).state;
}

const BATTLE_MAP_SEED = {
  battleMaps: {
    MANUAL: {
      'bm-seed-001': {
        id: 'bm-seed-001',
        campaignCode: 'MANUAL',
        name: 'Throne Room',
        mapImageUrl: 'https://example.com/map.png',
        mapImageSize: { w: 1024, h: 768 },
        canvasState: '{"shapes":[]}',
        dmOnlyElements: { 'shape-1': true },
        gridEnabled: true,
        linkedEncounterIds: ['enc-seed-01'],
        createdAt: '2000-01-01T00:00:00.000Z',
        updatedAt: '2000-01-02T00:00:00.000Z',
      },
    },
  },
};

const LOCATION_SEED = {
  locations: {
    MANUAL: {
      'loc-seed-001': {
        id: 'loc-seed-001',
        campaignCode: 'MANUAL',
        name: 'City of Waterdeep',
        mapImageUrl: 'https://example.com/waterdeep.png',
        mapImageSize: { w: 2048, h: 1536 },
        canvasState: '{"pins":[]}',
        dmOnlyElements: {},
        gridEnabled: false,
        createdAt: '2000-01-01T00:00:00.000Z',
        updatedAt: '2000-01-02T00:00:00.000Z',
      },
    },
  },
};

const CASES: MismatchCase[] = [
  {
    name: 'playerStore',
    key: 'rollkeeper-player-data',
    version: 1,
    seed: stateOf(PLAYER_DATA_LEGACY),
    load: async () => (await import('@/store/playerStore')).usePlayerStore,
  },
  {
    name: 'dmStore',
    key: 'rollkeeper-dm-data',
    version: 1,
    seed: stateOf(DM_DATA_LEGACY),
    load: async () => (await import('@/store/dmStore')).useDmStore,
  },
  {
    name: 'magicItemLibraryStore',
    key: 'rollkeeper-dm-magic-item-library',
    version: 1,
    seed: stateOf(MAGIC_ITEM_LIBRARY_LEGACY),
    load: async () =>
      (await import('@/store/magicItemLibraryStore')).useMagicItemLibraryStore,
  },
  {
    name: 'battleMapStore',
    key: 'rollkeeper-battlemap-data',
    version: 0,
    seed: BATTLE_MAP_SEED,
    load: async () =>
      (await import('@/store/battleMapStore')).useBattleMapStore,
  },
  {
    name: 'locationStore',
    key: 'rollkeeper-location-data',
    version: 0,
    seed: LOCATION_SEED,
    load: async () => (await import('@/store/locationStore')).useLocationStore,
  },
];

/** The store's data fields, as JSON would persist them (actions dropped). */
function dataOf(store: StoreHandle): Record<string, unknown> {
  return JSON.parse(JSON.stringify(store.getState())) as Record<
    string,
    unknown
  >;
}

async function versionOf(load: MismatchCase['load']): Promise<number> {
  vi.resetModules();
  localStorage.clear();
  const store = await load();
  return store.persist.getOptions().version ?? 0;
}

/** Seeds `{state, version}` under `key`, then imports the store fresh. */
async function hydrateFrom(
  { key, seed, load }: MismatchCase,
  version: number
): Promise<StoreHandle> {
  vi.resetModules();
  localStorage.clear();
  localStorage.setItem(key, JSON.stringify({ state: seed, version }));
  return load();
}

describe.each(CASES)('$name rehydration across persist versions', c => {
  beforeEach(() => {
    // dmStore mints a dmId from the clock and Math.random at creation.
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2001-02-03T04:05:06.000Z'));
    vi.spyOn(Math, 'random').mockReturnValue(0.123456789);
    vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.spyOn(console, 'log').mockImplementation(() => {});
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    localStorage.clear();
  });

  it('keeps its persist version and has a migrate', async () => {
    expect(await versionOf(c.load)).toBe(c.version);
    expect((await c.load()).persist.getOptions().migrate).toBeTypeOf(
      'function'
    );
  });

  it('applies saved state stamped with its own version', async () => {
    const version = await versionOf(c.load);
    const store = await hydrateFrom(c, version);

    expect(dataOf(store)).toMatchObject(c.seed);
    expect(localStorage.getItem(c.key)).toBe(
      JSON.stringify({ state: c.seed, version })
    );
  });

  it.each([
    ['lower', -1],
    ['higher', 1],
  ])('keeps saved state stamped with a %s version', async (_label, offset) => {
    const version = await versionOf(c.load);
    const sameVersion = dataOf(await hydrateFrom(c, version));

    const store = await hydrateFrom(c, version + offset);

    expect(dataOf(store)).toEqual(sameVersion);
    expect(dataOf(store)).toMatchObject(c.seed);
    expect(console.error).not.toHaveBeenCalled();
    // zustand writes a migrated result back, stamped with the store's own
    // version; the saved data itself survives.
    const stored = JSON.parse(localStorage.getItem(c.key)!) as {
      state: unknown;
      version: number;
    };
    expect(stored).toEqual({ state: sameVersion, version });
    expect(stored.state).toMatchObject(c.seed);
  });
});
