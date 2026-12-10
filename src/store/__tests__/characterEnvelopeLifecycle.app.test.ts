/**
 * The envelope lifecycle as the root layout starts it (`PersistedStores`):
 * roster characters that were never opened get their envelope, and a
 * deleted character's envelope is removed.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render } from '@testing-library/react';
import { createElement } from 'react';

import {
  readCharacterEnvelope,
  characterEnvelopeKey,
} from '@/lib/characterCanonicalStorage';
import {
  rosterEntryFor,
  snapshotLocalStorage,
  storedCharacter,
  writeEnvelope,
} from '@/test/storedCharacterFixtures';
import { PLAYER_STORAGE_KEY } from '@/utils/constants';

function envelopeKeys(): string[] {
  return Object.keys(snapshotLocalStorage())
    .filter(key => key.startsWith('rollkeeper-character:'))
    .sort();
}

async function flush(): Promise<void> {
  for (let i = 0; i < 5; i++) await new Promise(r => setTimeout(r, 0));
}

/** Web Locks with only what the backfill uses: `ifAvailable` requests. */
function installFreeLocks(): void {
  const request = async (
    _name: string,
    _options: { ifAvailable?: boolean },
    callback: (lock: { name: string } | null) => unknown
  ) => callback({ name: _name });
  vi.stubGlobal('BroadcastChannel', vi.fn());
  Object.defineProperty(navigator, 'locks', {
    configurable: true,
    value: { request },
  });
}

describe('character envelope lifecycle in the app', () => {
  beforeEach(() => {
    window.localStorage.clear();
    vi.resetModules();
  });

  afterEach(() => {
    Reflect.deleteProperty(navigator, 'locks');
    vi.unstubAllGlobals();
    window.localStorage.clear();
  });

  it('writes an envelope for roster characters that were never opened', async () => {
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
    const rosterBefore = window.localStorage.getItem(PLAYER_STORAGE_KEY);

    const { PersistedStores } = await import('@/components/PersistedStores');
    installFreeLocks();
    render(createElement(PersistedStores));
    await flush();

    expect(envelopeKeys()).toEqual([
      characterEnvelopeKey('char-a'),
      characterEnvelopeKey('char-b'),
    ]);
    expect(readCharacterEnvelope('char-b')?.character.revision).toBe(5);
    expect(window.localStorage.getItem(PLAYER_STORAGE_KEY)).toBe(rosterBefore);
  });

  it('removes a deleted character envelope', async () => {
    const { PersistedStores } = await import('@/components/PersistedStores');
    const { usePlayerStore } = await import('@/store/playerStore');
    render(createElement(PersistedStores));
    const character = storedCharacter('char-a', { revision: 2 });
    const kept = storedCharacter('char-b', { revision: 2 });
    usePlayerStore.setState({
      characters: [rosterEntryFor(character), rosterEntryFor(kept)],
      characterTombstones: {},
    });
    writeEnvelope(character);
    writeEnvelope(kept);

    usePlayerStore.getState().deleteCharacter('char-a');
    await flush();

    expect(envelopeKeys()).toEqual([characterEnvelopeKey('char-b')]);
  });
});
