/**
 * Which stored copy of a character the sheet loads, for each arrangement of
 * roster blob, envelope and legacy slot, and that loading reads storage
 * without writing it.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { renderHook } from '@testing-library/react';

import { useCharacterRosterSync } from '../useCharacterRosterSync';
import { useCharacterStore } from '@/store/characterStore';
import {
  ENVELOPE_MARK,
  ROSTER_MARK,
  STORED_SCENARIOS,
  arrangeScenario,
  snapshotLocalStorage,
  storedCharacter,
  writeEnvelope,
  writeLegacySlot,
  type StoredScenario,
} from '@/test/storedCharacterFixtures';
import type { CharacterState } from '@/types/character';
import type { PlayerCharacter } from '@/types/player';

const EXPECTED: Record<StoredScenario, string> = {
  'roster only': ROSTER_MARK,
  'envelope fresher': ENVELOPE_MARK,
  'envelope staler': ROSTER_MARK,
  'legacy slot holds another character': ROSTER_MARK,
};

function loadSheet(entry: PlayerCharacter): CharacterState {
  const loadCharacterState = vi.fn();
  renderHook(() =>
    useCharacterRosterSync({
      playerCharacter: entry,
      hasHydrated: true,
      characterId: entry.id,
      character: storedCharacter('nothing-loaded'),
      loadCharacterState,
      updateCharacterData: vi.fn(),
    })
  );
  expect(loadCharacterState).toHaveBeenCalledTimes(1);
  return loadCharacterState.mock.calls[0]![0] as CharacterState;
}

describe('useCharacterRosterSync stored character', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    window.localStorage.clear();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    window.localStorage.clear();
    useCharacterStore.setState({
      intentWatermarks: {},
      appliedTransferIds: [],
    });
  });

  it.each(STORED_SCENARIOS)('%s', scenario => {
    const entry = arrangeScenario('char-1', scenario);
    const before = snapshotLocalStorage();
    const setItem = vi.spyOn(Storage.prototype, 'setItem');

    const loaded = loadSheet(entry);

    expect(loaded.playerName).toBe(EXPECTED[scenario]);
    expect(setItem).not.toHaveBeenCalled();
    expect(snapshotLocalStorage()).toEqual(before);
  });

  it('loads the envelope when its stamps equal the roster blob', () => {
    const stamps = { revision: 3, lastMutatedAt: 100, lastMutatedBy: 'tab-a' };
    writeEnvelope(
      storedCharacter('char-1', { ...stamps, playerName: ENVELOPE_MARK })
    );
    const entry = arrangeScenario('char-1', 'roster only');
    entry.characterData = { ...entry.characterData, ...stamps };

    expect(loadSheet(entry).playerName).toBe(ENVELOPE_MARK);
  });

  it('loads the legacy slot when it holds this character and is fresher', () => {
    writeLegacySlot(
      storedCharacter('char-1', { revision: 4, playerName: ENVELOPE_MARK })
    );
    const entry = arrangeScenario('char-1', 'roster only');

    expect(loadSheet(entry).playerName).toBe(ENVELOPE_MARK);
  });
});
