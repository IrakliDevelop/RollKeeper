import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  CALENDAR_DATA_AFTER,
  CALENDAR_DATA_LEGACY,
  COMBAT_LOG_AFTER,
  COMBAT_LOG_LEGACY,
  DM_DATA_AFTER,
  DM_DATA_LEGACY,
  ENCOUNTER_DATA_AFTER,
  ENCOUNTER_DATA_LEGACY,
  MAGIC_ITEM_LIBRARY_AFTER,
  MAGIC_ITEM_LIBRARY_LEGACY,
  NPC_DATA_AFTER,
  NPC_DATA_LEGACY,
} from './dmPersistedFormat.fixtures';
import type { DamageEvent } from '@/types/combatLog';

/**
 * Pins the localStorage format of the six DM data stores, byte for byte.
 *
 * Each case loads a legacy value into localStorage, imports the store fresh
 * (so it hydrates at creation, as on a page load), checks the hydrated state
 * and that hydration wrote nothing back, applies one ordinary edit, and checks
 * the exact string written under the same key: the `{state, version}`
 * envelope, key order, untouched foreign fields and all.
 *
 * The second pass seeds the per-campaign cloud authority markers a browser
 * could still hold from a build with the cloud flags on. With default flags
 * they must change nothing.
 */

/** What a case does once its store module has been imported fresh. */
interface LoadedStore {
  checkHydrated: () => void;
  edit: () => void;
}

interface PersistedFormatCase {
  name: string;
  key: string;
  legacy: string;
  after: string;
  load: () => Promise<LoadedStore>;
}

const CASES: PersistedFormatCase[] = [
  {
    name: 'dmStore (campaign settings)',
    key: 'rollkeeper-dm-data',
    legacy: DM_DATA_LEGACY,
    after: DM_DATA_AFTER,
    load: async () => {
      const { useDmStore } = await import('@/store/dmStore');
      return {
        checkHydrated: () => {
          const state = useDmStore.getState();
          expect(state.dmId).toBe('dm-manual-browser');
          expect(state.campaigns.map(c => c.code)).toEqual([
            'MANUAL',
            'SECOND',
          ]);
          expect(state.getCampaign('MANUAL')?.playerCounters).toEqual({
            'player-seed-01': 3,
            'player-seed-02': 0,
          });
        },
        edit: () => {
          const state = useDmStore.getState();
          state.updateCampaign('MANUAL', { stackableInspiration: true });
          state.adjustPlayerCounter('SECOND', 'player-seed-03', 3);
        },
      };
    },
  },
  {
    name: 'calendarStore',
    key: 'rollkeeper-calendar-data',
    legacy: CALENDAR_DATA_LEGACY,
    after: CALENDAR_DATA_AFTER,
    load: async () => {
      const { useCalendarStore } = await import('@/store/calendarStore');
      return {
        checkHydrated: () => {
          const state = useCalendarStore.getState();
          expect(state.getCalendar('MANUAL')?.currentTime).toBe(7776000000);
          expect(state.getCalendar('MANUAL')?.events).toHaveLength(2);
          expect(state.getCalendar('SECOND')?.weather).toBe('rain');
        },
        edit: () => {
          const state = useCalendarStore.getState();
          state.advanceTime('MANUAL', 3_600_000);
          state.setWeather('SECOND', 'cloudy');
        },
      };
    },
  },
  {
    name: 'magicItemLibraryStore',
    key: 'rollkeeper-dm-magic-item-library',
    legacy: MAGIC_ITEM_LIBRARY_LEGACY,
    after: MAGIC_ITEM_LIBRARY_AFTER,
    load: async () => {
      const { useMagicItemLibraryStore } = await import(
        '@/store/magicItemLibraryStore'
      );
      return {
        checkHydrated: () => {
          const state = useMagicItemLibraryStore.getState();
          expect(state.getItems('MANUAL').map(item => item.id)).toEqual([
            'magic-seed-001',
            'magic-seed-002',
          ]);
          expect(state.getItems('SECOND')).toHaveLength(1);
        },
        edit: () => {
          useMagicItemLibraryStore
            .getState()
            .updateItem('MANUAL', 'magic-seed-002', { isEquipped: true });
        },
      };
    },
  },
  {
    name: 'npcStore',
    key: 'rollkeeper-npc-data',
    legacy: NPC_DATA_LEGACY,
    after: NPC_DATA_AFTER,
    load: async () => {
      const { useNPCStore } = await import('@/store/npcStore');
      return {
        checkHydrated: () => {
          const state = useNPCStore.getState();
          expect(state.getNPC('MANUAL', 'npc-seed-001')?.currentHp).toBe(21);
          expect(state.getNPCsForCampaign('SECOND')).toHaveLength(1);
        },
        edit: () => {
          useNPCStore
            .getState()
            .updateNPC('MANUAL', 'npc-seed-001', { currentHp: 14 });
        },
      };
    },
  },
  {
    name: 'encounterStore',
    key: 'rollkeeper-encounter-data',
    legacy: ENCOUNTER_DATA_LEGACY,
    after: ENCOUNTER_DATA_AFTER,
    load: async () => {
      const { useEncounterStore } = await import('@/store/encounterStore');
      return {
        checkHydrated: () => {
          const state = useEncounterStore.getState();
          expect(state.getEncounter('encounter-seed-002')?.name).toBe(
            'Wolves on the Ridge'
          );
          expect(state.getEncountersByCampaign('SECOND')).toHaveLength(2);
        },
        edit: () => {
          useEncounterStore.getState().updateEncounter('encounter-seed-002', {
            name: 'Wolves on the Upper Ridge',
          });
        },
      };
    },
  },
  {
    name: 'combatLogStore (combat log archive)',
    key: 'rollkeeper-combat-log',
    legacy: COMBAT_LOG_LEGACY,
    after: COMBAT_LOG_AFTER,
    load: async () => {
      const { useCombatLogStore } = await import('@/store/combatLogStore');
      return {
        checkHydrated: () => {
          const state = useCombatLogStore.getState();
          expect(Object.keys(state.encounters)).toHaveLength(6);
          expect(
            state.encounters['combat-log-archive-seed-001'].events
          ).toHaveLength(5);
        },
        edit: () => {
          const damage: Omit<DamageEvent, 'id' | 'timestamp'> = {
            type: 'damage',
            round: 2,
            turn: 1,
            encounterId: 'encounter-seed-002',
            sourceId: 'seed-ranger-01',
            sourceName: 'Synthetic Ranger',
            targetId: 'seed-wolf-01',
            targetName: 'Synthetic Wolf',
            amount: 6,
            damageType: 'piercing',
            weaponOrSpellName: 'Longbow',
          };
          useCombatLogStore
            .getState()
            .logEvent('combat-log-archive-seed-002', damage);
        },
      };
    },
  },
];

const MARKER_CAMPAIGNS = ['MANUAL', 'SECOND'] as const;

/** Valid-shaped cloud authority markers for both seeded campaigns. */
function seedCloudAuthorityMarkers() {
  for (const code of MARKER_CAMPAIGNS) {
    const marker = JSON.stringify({
      version: 1,
      authority: 'indexedDB',
      epoch: 1,
      campaignId: `campaign-${code}`,
    });
    localStorage.setItem(
      `rollkeeper:campaign-settings-projection-authority:${code}`,
      marker
    );
    localStorage.setItem(
      `rollkeeper:calendar-projection-authority:${code}`,
      marker
    );
    localStorage.setItem(`rollkeeper:magic-item-authority:${code}`, marker);
    localStorage.setItem(`rollkeeper:npc-authority:${code}`, marker);
    localStorage.setItem(`rollkeeper:encounter-authority:${code}`, marker);
    localStorage.setItem(
      `rollkeeper:combat-log-archive-authority:${code}`,
      JSON.stringify({
        version: 1,
        campaignCode: code,
        authority: 'indexedDB',
        epoch: 1,
        accountId: 'account-seed',
        campaignId: `campaign-${code}`,
      })
    );
  }
}

describe.each([
  ['no cloud authority markers', false],
  ['stale cloud authority markers present', true],
])('DM store persisted format with default flags (%s)', (_label, markers) => {
  beforeEach(() => {
    vi.resetModules();
    localStorage.clear();
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2001-02-03T04:05:06.000Z'));
    vi.spyOn(Math, 'random').mockReturnValue(0.123456789);
    if (markers) seedCloudAuthorityMarkers();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    localStorage.clear();
  });

  it.each(CASES)(
    '$name rehydrates its legacy value and writes it back byte for byte',
    async ({ key, legacy, after, load }) => {
      localStorage.setItem(key, legacy);

      const store = await load();

      // Hydrated synchronously at creation, and hydration wrote nothing.
      store.checkHydrated();
      expect(localStorage.getItem(key)).toBe(legacy);

      store.edit();

      expect(localStorage.getItem(key)).toBe(after);
    }
  );
});
