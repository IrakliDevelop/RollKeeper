/**
 * Envelope removal only for ids the saved roster records as deleted, and
 * the write adapter refusing a deleted character's id.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  armCanonicalPersistence,
  characterEnvelopeKey,
  createPerCharacterStorage,
  setRetiredCharacterIds,
} from '@/lib/characterCanonicalStorage';
import {
  deletedCharacterIds,
  removeDeletedCharacterEnvelopes,
} from '@/lib/characterEnvelopeRemoval';
import {
  rosterEntryFor,
  snapshotLocalStorage,
  storedCharacter,
  writeEnvelope,
} from '@/test/storedCharacterFixtures';
import { PLAYER_STORAGE_KEY } from '@/utils/constants';
import type { CharacterDeletionTombstone } from '@/store/playerStore';
import type { PlayerCharacter } from '@/types/player';

function tombstone(
  id: string,
  marks: { deletedAt: number; resolvedAt?: number }
): CharacterDeletionTombstone {
  return {
    id,
    ...marks,
    beforeImage: rosterEntryFor(storedCharacter(id)),
  };
}

function writeRoster(
  characters: PlayerCharacter[],
  characterTombstones: Record<string, CharacterDeletionTombstone>
): void {
  window.localStorage.setItem(
    PLAYER_STORAGE_KEY,
    JSON.stringify({ state: { characters, characterTombstones }, version: 1 })
  );
}

describe('deletedCharacterIds', () => {
  it('lists active tombstones without a roster entry', () => {
    const ids = deletedCharacterIds({
      characters: [{ id: 'listed' }],
      characterTombstones: {
        deleted: tombstone('deleted', { deletedAt: 5 }),
        restored: tombstone('restored', { deletedAt: 5, resolvedAt: 6 }),
        listed: tombstone('listed', { deletedAt: 5 }),
      },
    });

    expect([...ids]).toEqual(['deleted']);
  });
});

describe('removeDeletedCharacterEnvelopes', () => {
  beforeEach(() => window.localStorage.clear());
  afterEach(() => {
    vi.restoreAllMocks();
    window.localStorage.clear();
  });

  it('removes only envelopes of ids the saved roster records as deleted', () => {
    for (const id of ['deleted', 'restored', 'listed', 'orphan']) {
      writeEnvelope(storedCharacter(id));
    }
    writeRoster([rosterEntryFor(storedCharacter('listed'))], {
      deleted: tombstone('deleted', { deletedAt: 5 }),
      restored: tombstone('restored', { deletedAt: 5, resolvedAt: 6 }),
    });

    const removed = removeDeletedCharacterEnvelopes([
      'deleted',
      'restored',
      'listed',
      'orphan',
    ]);

    expect(removed).toEqual(['deleted']);
    expect(Object.keys(snapshotLocalStorage()).sort()).toEqual([
      characterEnvelopeKey('listed'),
      characterEnvelopeKey('orphan'),
      characterEnvelopeKey('restored'),
      PLAYER_STORAGE_KEY,
    ]);
  });

  it('removes nothing when the saved roster does not record the deletion', () => {
    writeEnvelope(storedCharacter('deleted'));
    writeRoster([rosterEntryFor(storedCharacter('deleted'))], {});

    expect(removeDeletedCharacterEnvelopes(['deleted'])).toEqual([]);
    expect(
      window.localStorage.getItem(characterEnvelopeKey('deleted'))
    ).not.toBeNull();
  });

  it.each([
    ['missing', null],
    ['corrupt', '{nope'],
  ])('removes nothing when the saved roster is %s', (_name, roster) => {
    writeEnvelope(storedCharacter('deleted'));
    if (roster) window.localStorage.setItem(PLAYER_STORAGE_KEY, roster);
    const before = snapshotLocalStorage();

    expect(removeDeletedCharacterEnvelopes(['deleted'])).toEqual([]);
    expect(snapshotLocalStorage()).toEqual(before);
  });

  it('does not read the roster when no id has an envelope', () => {
    writeRoster([], { deleted: tombstone('deleted', { deletedAt: 5 }) });
    const getItem = vi.spyOn(Storage.prototype, 'getItem');

    expect(removeDeletedCharacterEnvelopes(['deleted'])).toEqual([]);
    expect(getItem).not.toHaveBeenCalledWith(PLAYER_STORAGE_KEY);
  });
});

describe('createPerCharacterStorage and deleted characters', () => {
  afterEach(() => {
    setRetiredCharacterIds(new Set());
    armCanonicalPersistence('');
    window.localStorage.clear();
  });

  it('never writes the envelope of a deleted character', () => {
    const value = JSON.stringify({
      state: { character: storedCharacter('char-a') },
      version: 0,
    });
    armCanonicalPersistence('char-a');
    setRetiredCharacterIds(new Set(['char-a']));

    createPerCharacterStorage().setItem('n', value);
    expect(window.localStorage.getItem(characterEnvelopeKey('char-a'))).toBe(
      null
    );

    setRetiredCharacterIds(new Set());
    createPerCharacterStorage().setItem('n', value);
    expect(window.localStorage.getItem(characterEnvelopeKey('char-a'))).toBe(
      value
    );
  });
});
