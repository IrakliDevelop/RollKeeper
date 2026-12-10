/**
 * Which stored copy of a character `duplicateCharacter` copies, and exactly
 * what the duplicate writes to localStorage: the roster key once, with the
 * original entry untouched and one new entry appended. No envelope is
 * written or changed.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { usePlayerStore } from '@/store/playerStore';
import {
  ENVELOPE_MARK,
  ROSTER_MARK,
  STORED_SCENARIOS,
  arrangeScenario,
  snapshotLocalStorage,
  type StoredScenario,
} from '@/test/storedCharacterFixtures';
import { PLAYER_STORAGE_KEY } from '@/utils/constants';
import type { PlayerCharacter } from '@/types/player';

const EXPECTED: Record<StoredScenario, { mark: string; revision: number }> = {
  'roster only': { mark: ROSTER_MARK, revision: 3 },
  'envelope fresher': { mark: ENVELOPE_MARK, revision: 4 },
  'envelope staler': { mark: ROSTER_MARK, revision: 3 },
  'legacy slot holds another character': { mark: ROSTER_MARK, revision: 3 },
};

function persistedRoster(): PlayerCharacter[] {
  const raw = window.localStorage.getItem(PLAYER_STORAGE_KEY);
  return (JSON.parse(raw!) as { state: { characters: PlayerCharacter[] } })
    .state.characters;
}

describe('duplicateCharacter stored character', () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    usePlayerStore.setState({ characters: [], characterTombstones: {} });
    window.localStorage.clear();
  });

  it.each(STORED_SCENARIOS)('%s', scenario => {
    const entry = arrangeScenario('char-1', scenario);
    usePlayerStore.setState({ characters: [entry], characterTombstones: {} });
    const before = snapshotLocalStorage();
    const originalPersisted = JSON.stringify(persistedRoster()[0]);
    const setItem = vi.spyOn(Storage.prototype, 'setItem');

    const newId = usePlayerStore
      .getState()
      .duplicateCharacter('char-1', 'Brin (Copy)');

    const copy = usePlayerStore.getState().getCharacterById(newId)!;
    expect(copy.characterData.playerName).toBe(EXPECTED[scenario].mark);
    expect(copy.characterData.revision).toBe(EXPECTED[scenario].revision);
    expect(copy.characterData.id).toBe(newId);
    expect(copy.characterData.name).toBe('Brin (Copy)');
    expect(copy.name).toBe('Brin (Copy)');
    expect(copy.tags).toEqual(['duplicate']);

    // Exactly one write, to the roster key.
    expect(setItem.mock.calls.map(([key]) => key)).toEqual([
      PLAYER_STORAGE_KEY,
    ]);
    const after = snapshotLocalStorage();
    for (const key of Object.keys(before)) {
      if (key !== PLAYER_STORAGE_KEY) expect(after[key]).toBe(before[key]);
    }
    expect(Object.keys(after).sort()).toEqual(Object.keys(before).sort());
    const roster = persistedRoster();
    expect(roster.map(c => c.id)).toEqual(['char-1', newId]);
    expect(JSON.stringify(roster[0])).toBe(originalPersisted);
    expect(roster[1]!.characterData.playerName).toBe(EXPECTED[scenario].mark);
  });
});
