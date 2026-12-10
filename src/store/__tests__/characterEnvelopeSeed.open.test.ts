/**
 * Opening a seeded character gives exactly what opening it without the
 * seed gives: same character after migration, same revision, no unsaved
 * changes, same dedup state, same roster and envelope bytes afterwards.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { renderHook } from '@testing-library/react';

import type { ExclusiveCharacterRunner } from '@/lib/characterEnvelopeBackfill';
import {
  rosterEntryFor,
  snapshotLocalStorage,
  storedCharacter,
  writeLegacySlot,
} from '@/test/storedCharacterFixtures';
import { makeWizard } from '@/utils/__tests__/test-utils';
import { PLAYER_STORAGE_KEY } from '@/utils/constants';
import type { CharacterState } from '@/types/character';

const free: ExclusiveCharacterRunner = async (_id, task) => {
  task();
  return true;
};

function oldSave(character: CharacterState): CharacterState {
  return JSON.parse(
    JSON.stringify({ ...character, schemaVersion: undefined })
  ) as CharacterState;
}

interface Fixture {
  roster: CharacterState;
  legacy?: CharacterState;
}

const FIXTURES: Record<string, Fixture> = {
  'an old unstamped save': {
    roster: oldSave(storedCharacter('char-a', { revision: 3 })),
  },
  'a spellcaster whose slots a load recalculates': {
    roster: makeWizard({ id: 'char-a', revision: 2 }),
  },
  'a fresher legacy single-slot copy': {
    roster: storedCharacter('char-a', { revision: 2 }),
    legacy: storedCharacter('char-a', { revision: 4, playerName: 'legacy' }),
  },
};

/** Deterministic `Math.random`, so generated ids match between runs. */
function seedRandom(): void {
  let n = 0;
  vi.spyOn(Math, 'random').mockImplementation(() => {
    n = (n * 9301 + 49297) % 233280;
    return n / 233280;
  });
}

async function openSheet(fixture: Fixture, seed: boolean) {
  vi.resetModules();
  vi.restoreAllMocks();
  window.localStorage.clear();
  seedRandom();
  vi.setSystemTime(new Date('2026-12-01T12:00:00.000Z'));
  if (fixture.legacy) writeLegacySlot(fixture.legacy);
  window.localStorage.setItem(
    PLAYER_STORAGE_KEY,
    JSON.stringify({
      state: {
        characters: [rosterEntryFor(fixture.roster)],
        characterTombstones: {},
      },
      version: 1,
    })
  );
  const { usePlayerStore } = await import('@/store/playerStore');
  const { useCharacterStore } = await import('@/store/characterStore');
  const { useCharacterRosterSync } = await import(
    '@/hooks/useCharacterRosterSync'
  );
  const { ensureCharacterEnvelopes } = await import(
    '@/lib/characterEnvelopeBackfill'
  );
  if (seed) {
    const result = await ensureCharacterEnvelopes(
      usePlayerStore.getState().characters,
      { runExclusive: free }
    );
    expect(result.seeded).toEqual(['char-a']);
  }

  const view = renderHook(() => {
    const character = useCharacterStore(s => s.character);
    const playerCharacter = usePlayerStore(s =>
      s.characters.find(entry => entry.id === 'char-a')
    );
    return useCharacterRosterSync({
      playerCharacter,
      hasHydrated: true,
      characterId: 'char-a',
      character,
      loadCharacterState: useCharacterStore.getState().loadCharacterState,
      updateCharacterData: usePlayerStore.getState().updateCharacterData,
    });
  });
  await vi.advanceTimersByTimeAsync(500);

  const state = useCharacterStore.getState();
  const storage = snapshotLocalStorage();
  view.unmount();
  return {
    character: state.character,
    hasUnsavedChanges: state.hasUnsavedChanges,
    saveStatus: state.saveStatus,
    intentWatermarks: state.intentWatermarks,
    appliedTransferIds: state.appliedTransferIds,
    storage,
  };
}

describe('opening a seeded character', () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    window.localStorage.clear();
  });

  it.each(Object.keys(FIXTURES))('%s', async name => {
    vi.useFakeTimers();
    const fixture = FIXTURES[name]!;

    const withoutSeed = await openSheet(fixture, false);
    const withSeed = await openSheet(fixture, true);

    expect(withSeed.character).toEqual(withoutSeed.character);
    expect(withSeed.character.revision).toBe(withoutSeed.character.revision);
    expect(withSeed.hasUnsavedChanges).toBe(false);
    expect(withSeed.saveStatus).toBe(withoutSeed.saveStatus);
    expect(withSeed.intentWatermarks).toEqual(withoutSeed.intentWatermarks);
    expect(withSeed.appliedTransferIds).toEqual(withoutSeed.appliedTransferIds);
    expect(withSeed.storage[PLAYER_STORAGE_KEY]).toBe(
      withoutSeed.storage[PLAYER_STORAGE_KEY]
    );
    expect(withSeed.storage).toEqual(withoutSeed.storage);
  });
});
