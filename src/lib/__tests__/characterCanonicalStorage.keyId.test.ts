/**
 * A per-character envelope key whose stored character has another id.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { renderHook } from '@testing-library/react';

import {
  characterEnvelopeKey,
  readCharacterEnvelope,
} from '@/lib/characterCanonicalStorage';
import { useCharacterRosterSync } from '@/hooks/useCharacterRosterSync';
import {
  ENVELOPE_MARK,
  ROSTER_MARK,
  rosterEntryFor,
  storedCharacter,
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

  it('readCharacterEnvelope returns the other character', () => {
    writeUnderKey('char-a', storedCharacter('char-b', { revision: 9 }));

    expect(readCharacterEnvelope('char-a')?.character.id).toBe('char-b');
  });

  it('the sheet load uses the envelope', () => {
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
    expect(loaded.playerName).toBe(ENVELOPE_MARK);
  });
});
