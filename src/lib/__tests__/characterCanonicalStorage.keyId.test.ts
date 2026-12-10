/**
 * A per-character envelope key whose stored character has another id is
 * treated as absent: the reader falls through to the legacy slot, then to
 * the roster blob.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { renderHook } from '@testing-library/react';

import {
  characterEnvelopeKey,
  readCharacterEnvelope,
} from '@/lib/characterCanonicalStorage';
import { readStoredCharacter } from '@/lib/storedCharacter';
import { useCharacterRosterSync } from '@/hooks/useCharacterRosterSync';
import {
  ENVELOPE_MARK,
  ROSTER_MARK,
  rosterEntryFor,
  storedCharacter,
  writeLegacySlot,
} from '@/test/storedCharacterFixtures';
import type { CharacterState } from '@/types/character';

function writeUnderKey(keyId: string, character: CharacterState): void {
  window.localStorage.setItem(
    characterEnvelopeKey(keyId),
    JSON.stringify({
      state: { character, intentWatermarks: {}, appliedTransferIds: [] },
      version: 0,
    })
  );
}

describe('envelope key and character id differ', () => {
  afterEach(() => {
    window.localStorage.clear();
    vi.restoreAllMocks();
  });

  it('readCharacterEnvelope treats the key as absent', () => {
    writeUnderKey('char-a', storedCharacter('char-b', { revision: 9 }));

    expect(readCharacterEnvelope('char-a')).toBeNull();
  });

  it('falls back to a legacy slot holding the requested character', () => {
    writeUnderKey('char-a', storedCharacter('char-b', { revision: 9 }));
    writeLegacySlot(
      storedCharacter('char-a', { revision: 4, playerName: ENVELOPE_MARK })
    );

    expect(readCharacterEnvelope('char-a')?.character.playerName).toBe(
      ENVELOPE_MARK
    );
  });

  it('readStoredCharacter returns the roster blob', () => {
    writeUnderKey('char-a', storedCharacter('char-b', { revision: 9 }));
    const entry = rosterEntryFor(
      storedCharacter('char-a', { revision: 3, playerName: ROSTER_MARK })
    );

    expect(readStoredCharacter(entry).playerName).toBe(ROSTER_MARK);
  });

  it('the sheet load uses the roster blob', () => {
    writeUnderKey(
      'char-a',
      storedCharacter('char-b', { revision: 9, playerName: ENVELOPE_MARK })
    );
    const entry = rosterEntryFor(
      storedCharacter('char-a', { revision: 3, playerName: ROSTER_MARK })
    );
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

    const loaded = loadCharacterState.mock.calls[0]![0] as CharacterState;
    expect(loaded.id).toBe('char-a');
    expect(loaded.playerName).toBe(ROSTER_MARK);
  });
});
