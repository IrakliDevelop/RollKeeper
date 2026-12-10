/**
 * Every way a roster entry appears ends with an envelope for it; deleting
 * removes only that character's envelope; nothing else is ever removed.
 * Runs through the real stores, with a fresh module graph per test.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { ExclusiveCharacterRunner } from '@/lib/characterEnvelopeBackfill';
import { characterEnvelopeKey } from '@/lib/characterCanonicalStorage';
import {
  rosterEntryFor,
  snapshotLocalStorage,
  storedCharacter,
  writeEnvelope,
  writeLegacySlot,
} from '@/test/storedCharacterFixtures';
import { APP_VERSION, PLAYER_STORAGE_KEY } from '@/utils/constants';
import type { CharacterDeletionTombstone } from '@/store/playerStore';
import type { PlayerCharacter } from '@/types/player';

const free: ExclusiveCharacterRunner = async (_id, task) => {
  task();
  return true;
};

async function flush(): Promise<void> {
  for (let i = 0; i < 5; i++) await new Promise(r => setTimeout(r, 0));
}

function envelopeIds(): string[] {
  return Object.keys(snapshotLocalStorage())
    .filter(key => key.startsWith('rollkeeper-character:'))
    .map(key => key.slice('rollkeeper-character:'.length))
    .sort();
}

function envelopeCharacterId(id: string): string | undefined {
  const raw = window.localStorage.getItem(characterEnvelopeKey(id));
  return raw ? JSON.parse(raw).state.character.id : undefined;
}

function otherTabPersists(
  characters: PlayerCharacter[],
  characterTombstones: Record<string, CharacterDeletionTombstone> = {}
): void {
  const persisted = JSON.stringify({
    state: { characters, characterTombstones },
    version: 1,
  });
  window.localStorage.setItem(PLAYER_STORAGE_KEY, persisted);
  window.dispatchEvent(
    new StorageEvent('storage', {
      key: PLAYER_STORAGE_KEY,
      newValue: persisted,
      storageArea: window.localStorage,
    })
  );
}

async function boot(roster: PlayerCharacter[] = []) {
  if (roster.length > 0) {
    window.localStorage.setItem(
      PLAYER_STORAGE_KEY,
      JSON.stringify({
        state: { characters: roster, characterTombstones: {} },
        version: 1,
      })
    );
  }
  const { usePlayerStore } = await import('@/store/playerStore');
  const { startCharacterEnvelopeLifecycle } = await import(
    '@/store/characterEnvelopeLifecycle'
  );
  const stop = startCharacterEnvelopeLifecycle({ runExclusive: free });
  await flush();
  return { usePlayerStore, stop };
}

function rosterIds(characters: PlayerCharacter[]): string[] {
  return characters.map(entry => entry.id).sort();
}

describe('character envelope lifecycle', () => {
  let stop: () => void = () => {};

  beforeEach(() => {
    window.localStorage.clear();
    vi.resetModules();
  });

  afterEach(() => {
    stop();
    vi.doUnmock('@/lib/characterEnvelopeBackfill');
    vi.restoreAllMocks();
    window.localStorage.clear();
  });

  it('seeds every roster character after hydration', async () => {
    const booted = await boot([
      rosterEntryFor(storedCharacter('char-a')),
      rosterEntryFor(storedCharacter('char-b')),
    ]);
    stop = booted.stop;

    expect(envelopeIds()).toEqual(['char-a', 'char-b']);
  });

  it('seeds a created character', async () => {
    const booted = await boot();
    stop = booted.stop;

    const id = booted.usePlayerStore.getState().createCharacter('Brin');
    await flush();

    expect(envelopeIds()).toEqual([id]);
    expect(envelopeCharacterId(id)).toBe(id);
  });

  it('seeds each single import shape', async () => {
    const booted = await boot();
    stop = booted.stop;
    const { importCharacter } = booted.usePlayerStore.getState();

    importCharacter({
      version: APP_VERSION,
      exportDate: '2026-01-01T00:00:00.000Z',
      character: storedCharacter('from-export'),
    });
    await flush();
    importCharacter(storedCharacter('from-state'));
    await flush();
    importCharacter(rosterEntryFor(storedCharacter('from-entry')));
    await flush();

    const ids = rosterIds(booted.usePlayerStore.getState().characters);
    expect(ids).toHaveLength(3);
    expect(envelopeIds()).toEqual(ids);
    for (const id of ids) expect(envelopeCharacterId(id)).toBe(id);
  });

  it('seeds a backup bundle import in one pass', async () => {
    const backfill = await vi.importActual<
      typeof import('@/lib/characterEnvelopeBackfill')
    >('@/lib/characterEnvelopeBackfill');
    const ensure = vi.fn(backfill.ensureCharacterEnvelopes);
    vi.doMock('@/lib/characterEnvelopeBackfill', () => ({
      ...backfill,
      ensureCharacterEnvelopes: ensure,
    }));
    const booted = await boot();
    stop = booted.stop;
    ensure.mockClear();

    const { importCharacter } = booted.usePlayerStore.getState();
    ['one', 'two', 'three'].forEach(id =>
      importCharacter(rosterEntryFor(storedCharacter(id)))
    );
    await flush();

    expect(ensure).toHaveBeenCalledTimes(1);
    expect(envelopeIds()).toEqual(
      rosterIds(booted.usePlayerStore.getState().characters)
    );
  });

  it('seeds a duplicate and leaves the original envelope alone', async () => {
    const booted = await boot([
      rosterEntryFor(storedCharacter('char-a', { revision: 4 })),
    ]);
    stop = booted.stop;
    const originalEnvelope = window.localStorage.getItem(
      characterEnvelopeKey('char-a')
    );

    const copyId = booted.usePlayerStore
      .getState()
      .duplicateCharacter('char-a', 'Copy');
    await flush();

    expect(envelopeIds()).toEqual([copyId, 'char-a'].sort());
    expect(envelopeCharacterId(copyId)).toBe(copyId);
    expect(window.localStorage.getItem(characterEnvelopeKey('char-a'))).toBe(
      originalEnvelope
    );
  });

  it('seeds a character migrated from the legacy single slot', async () => {
    writeLegacySlot(storedCharacter('legacy-id', { revision: 6 }));
    const legacyBefore = window.localStorage.getItem('rollkeeper-character');

    const booted = await boot();
    stop = booted.stop;

    const [migrated] = booted.usePlayerStore.getState().characters;
    expect(migrated?.tags).toEqual(['migrated']);
    expect(envelopeIds()).toEqual([migrated!.id]);
    expect(envelopeCharacterId(migrated!.id)).toBe(migrated!.id);
    expect(window.localStorage.getItem('rollkeeper-character')).toBe(
      legacyBefore
    );
  });

  it('seeds a character adopted from another tab', async () => {
    const existing = rosterEntryFor(storedCharacter('char-a'));
    const booted = await boot([existing]);
    stop = booted.stop;

    otherTabPersists([existing, rosterEntryFor(storedCharacter('char-b'))]);
    await flush();

    expect(envelopeIds()).toEqual(['char-a', 'char-b']);
  });

  it('removes only the deleted character envelope', async () => {
    writeEnvelope(storedCharacter('orphan'));
    const booted = await boot([
      rosterEntryFor(storedCharacter('char-a')),
      rosterEntryFor(storedCharacter('char-b')),
    ]);
    stop = booted.stop;
    const kept = window.localStorage.getItem(characterEnvelopeKey('char-b'));

    booted.usePlayerStore.getState().deleteCharacter('char-a');
    await flush();

    expect(envelopeIds()).toEqual(['char-b', 'orphan']);
    expect(window.localStorage.getItem(characterEnvelopeKey('char-b'))).toBe(
      kept
    );
  });

  it('removes the envelope when another tab deleted the character', async () => {
    const a = rosterEntryFor(storedCharacter('char-a'));
    const b = rosterEntryFor(storedCharacter('char-b'));
    const booted = await boot([a, b]);
    stop = booted.stop;

    otherTabPersists([b], {
      'char-a': { id: 'char-a', deletedAt: Date.now(), beforeImage: a },
    });
    await flush();

    expect(rosterIds(booted.usePlayerStore.getState().characters)).toEqual([
      'char-b',
    ]);
    expect(envelopeIds()).toEqual(['char-b']);
  });

  it('removes a deleted character envelope left from before at startup', async () => {
    const a = rosterEntryFor(storedCharacter('char-a'));
    writeEnvelope(a.characterData);
    window.localStorage.setItem(
      PLAYER_STORAGE_KEY,
      JSON.stringify({
        state: {
          characters: [],
          characterTombstones: {
            'char-a': { id: 'char-a', deletedAt: 5, beforeImage: a },
          },
        },
        version: 1,
      })
    );

    const booted = await boot();
    stop = booted.stop;

    expect(envelopeIds()).toEqual([]);
  });

  it('keeps the envelope through archive and restore', async () => {
    const booted = await boot([rosterEntryFor(storedCharacter('char-a'))]);
    stop = booted.stop;
    const before = window.localStorage.getItem(characterEnvelopeKey('char-a'));

    booted.usePlayerStore.getState().archiveCharacter('char-a');
    await flush();
    expect(window.localStorage.getItem(characterEnvelopeKey('char-a'))).toBe(
      before
    );
    booted.usePlayerStore.getState().restoreCharacter('char-a');
    await flush();
    expect(window.localStorage.getItem(characterEnvelopeKey('char-a'))).toBe(
      before
    );
  });

  it('never removes an envelope without a roster entry or tombstone', async () => {
    writeEnvelope(storedCharacter('orphan'));
    const orphan = window.localStorage.getItem(characterEnvelopeKey('orphan'));
    const booted = await boot([rosterEntryFor(storedCharacter('char-a'))]);
    stop = booted.stop;

    booted.usePlayerStore.getState().resetStore();
    booted.usePlayerStore.getState().createCharacter('Brin');
    otherTabPersists([]);
    await flush();

    expect(window.localStorage.getItem(characterEnvelopeKey('orphan'))).toBe(
      orphan
    );
    expect(
      window.localStorage.getItem(characterEnvelopeKey('char-a'))
    ).not.toBe(null);
  });

  it('gives a re-imported deleted character a new id and envelope', async () => {
    const a = rosterEntryFor(storedCharacter('char-a'));
    const booted = await boot([a]);
    stop = booted.stop;

    booted.usePlayerStore.getState().deleteCharacter('char-a');
    await flush();
    const newId = booted.usePlayerStore.getState().importCharacter(a);
    await flush();

    expect(newId).not.toBe('char-a');
    expect(envelopeIds()).toEqual([newId]);
  });

  it('stops seeding for the page life after a quota failure, without a warning', async () => {
    const onQuota = vi.fn();
    window.addEventListener('rollkeeper:storage-quota-exceeded', onQuota);
    const realSetItem = Storage.prototype.setItem;
    const setItem = vi
      .spyOn(Storage.prototype, 'setItem')
      .mockImplementation(function (this: Storage, key, value) {
        if (key.startsWith('rollkeeper-character:')) {
          throw new DOMException('full', 'QuotaExceededError');
        }
        realSetItem.call(this, key, value);
      });
    const booted = await boot([rosterEntryFor(storedCharacter('char-a'))]);
    stop = booted.stop;

    booted.usePlayerStore.getState().createCharacter('Brin');
    await flush();
    window.removeEventListener('rollkeeper:storage-quota-exceeded', onQuota);

    const envelopeWrites = setItem.mock.calls.filter(([key]) =>
      key.startsWith('rollkeeper-character:')
    );
    expect(envelopeWrites).toHaveLength(1);
    expect(onQuota).not.toHaveBeenCalled();
    expect(envelopeIds()).toEqual([]);
  });
});
