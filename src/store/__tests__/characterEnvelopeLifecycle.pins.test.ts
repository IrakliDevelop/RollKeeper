/**
 * What the app does today with per-character envelopes of roster
 * characters that were never opened, and of deleted characters.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render } from '@testing-library/react';
import { createElement } from 'react';

import {
  rosterEntryFor,
  snapshotLocalStorage,
  storedCharacter,
  writeEnvelope,
} from '@/test/storedCharacterFixtures';
import { characterEnvelopeKey } from '@/lib/characterCanonicalStorage';
import { PLAYER_STORAGE_KEY } from '@/utils/constants';

function envelopeKeys(): string[] {
  return Object.keys(snapshotLocalStorage()).filter(key =>
    key.startsWith('rollkeeper-character:')
  );
}

async function flush(): Promise<void> {
  for (let i = 0; i < 5; i++) await new Promise(r => setTimeout(r, 0));
}

describe('character envelope lifecycle today', () => {
  beforeEach(() => {
    window.localStorage.clear();
    vi.resetModules();
  });

  afterEach(() => {
    window.localStorage.clear();
  });

  it('writes no envelope for roster characters that were never opened', async () => {
    const roster = [
      rosterEntryFor(storedCharacter('char-a', { revision: 2 })),
      rosterEntryFor(storedCharacter('char-b', { revision: 5 })),
    ];
    window.localStorage.setItem(
      PLAYER_STORAGE_KEY,
      JSON.stringify({
        state: { characters: roster, characterTombstones: {} },
        version: 1,
      })
    );

    const { PersistedStores } = await import('@/components/PersistedStores');
    render(createElement(PersistedStores));
    await flush();

    expect(envelopeKeys()).toEqual([]);
  });

  it('keeps a deleted character envelope', async () => {
    const { usePlayerStore } = await import('@/store/playerStore');
    const character = storedCharacter('char-a', { revision: 2 });
    usePlayerStore.setState({
      characters: [rosterEntryFor(character)],
      characterTombstones: {},
    });
    writeEnvelope(character);

    usePlayerStore.getState().deleteCharacter('char-a');
    await flush();

    expect(
      window.localStorage.getItem(characterEnvelopeKey('char-a'))
    ).not.toBeNull();
  });
});
