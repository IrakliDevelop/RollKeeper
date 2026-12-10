/**
 * `ensureCharacterEnvelopes` writes a per-character envelope for each roster
 * entry that has none, and touches nothing else.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  ENVELOPE_HEADROOM_PROBE_KEY,
  ensureCharacterEnvelopes,
  type ExclusiveCharacterRunner,
} from '@/lib/characterEnvelopeBackfill';
import {
  armCanonicalPersistence,
  characterEnvelopeKey,
  readCharacterEnvelope,
  setRetiredCharacterIds,
} from '@/lib/characterCanonicalStorage';
import { STORAGE_QUOTA_EVENT } from '@/lib/safeStorage';
import { readStoredCharacter } from '@/lib/storedCharacter';
import { validateLegacyEnvelope } from '@/lib/indexeddb/migrationValidation';
import { isGenericRestorePermitted } from '@/lib/deviceRecoveryRestorePolicy';
import { captureDeviceBackup } from '@/lib/deviceRecovery';
import { useCharacterStore } from '@/store/characterStore';
import {
  ENVELOPE_MARK,
  ROSTER_MARK,
  rosterEntryFor,
  snapshotLocalStorage,
  storedCharacter,
  writeEnvelope,
  writeLegacySlot,
} from '@/test/storedCharacterFixtures';
import { PLAYER_STORAGE_KEY } from '@/utils/constants';
import type { CharacterState } from '@/types/character';
import type { PlayerCharacter } from '@/types/player';

const SAVED_AT = new Date('2026-12-01T10:00:00.000Z');
const free: ExclusiveCharacterRunner = async (_id, task) => {
  task();
  return true;
};
const options = { runExclusive: free, now: () => SAVED_AT };

function writeRoster(entries: PlayerCharacter[]): void {
  window.localStorage.setItem(
    PLAYER_STORAGE_KEY,
    JSON.stringify({
      state: { characters: entries, characterTombstones: {} },
      version: 1,
    })
  );
}

function withoutLastSaved(raw: string): string {
  return raw.replace(/"lastSaved":"[^"]*"/, '"lastSaved":"*"');
}

/** What the app itself writes when this character is opened in a leader
 * tab: load it through the real store and capture what persist stores. */
function appWrittenEnvelope(character: CharacterState): {
  loaded: CharacterState;
  raw: string;
} {
  useCharacterStore.getState().loadCharacterState(character);
  const raw = window.localStorage.getItem(characterEnvelopeKey(character.id));
  return { loaded: useCharacterStore.getState().character, raw: raw! };
}

describe('ensureCharacterEnvelopes', () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    setRetiredCharacterIds(new Set());
    armCanonicalPersistence('');
    window.localStorage.clear();
  });

  it('writes the envelope the app writes for the same character', async () => {
    // A character as the app holds it after a load (migrated, stamped), so
    // loading it again changes nothing and the two writes can be compared.
    const { loaded } = appWrittenEnvelope(storedCharacter('char-a'));
    window.localStorage.clear();
    const { raw: reference } = appWrittenEnvelope(loaded);
    window.localStorage.clear();

    const result = await ensureCharacterEnvelopes(
      [rosterEntryFor(loaded)],
      options
    );

    const seeded = window.localStorage.getItem(characterEnvelopeKey('char-a'))!;
    expect(result.seeded).toEqual(['char-a']);
    expect(withoutLastSaved(seeded)).toBe(withoutLastSaved(reference));
    expect(JSON.parse(seeded).state.lastSaved).toBe(SAVED_AT.toISOString());
  });

  it('writes the stored character as it is, without migrating it', async () => {
    // An old save: no schema version, which a load would stamp.
    const character = JSON.parse(
      JSON.stringify({
        ...storedCharacter('char-a', { revision: 3 }),
        schemaVersion: undefined,
      })
    ) as CharacterState;

    await ensureCharacterEnvelopes([rosterEntryFor(character)], options);

    const seeded = readCharacterEnvelope('char-a')!;
    expect(seeded.character).toEqual(character);
    expect(seeded.intentWatermarks).toEqual({});
    expect(seeded.appliedTransferIds).toEqual([]);
  });

  it.each([
    [
      'fresher',
      () => writeEnvelope(storedCharacter('char-a', { revision: 9 })),
    ],
    ['staler', () => writeEnvelope(storedCharacter('char-a', { revision: 1 }))],
    [
      'corrupt',
      () =>
        window.localStorage.setItem(characterEnvelopeKey('char-a'), '{nope'),
    ],
    [
      'holding another character',
      () =>
        window.localStorage.setItem(
          characterEnvelopeKey('char-a'),
          JSON.stringify({ state: { character: storedCharacter('char-b') } })
        ),
    ],
  ])('leaves an existing %s envelope byte-identical', async (name, arrange) => {
    arrange();
    const entry = rosterEntryFor(storedCharacter('char-a', { revision: 5 }));
    writeRoster([entry]);
    const before = snapshotLocalStorage();
    const setItem = vi.spyOn(Storage.prototype, 'setItem');

    const result = await ensureCharacterEnvelopes([entry], options);

    expect(setItem).not.toHaveBeenCalled();
    expect(snapshotLocalStorage()).toEqual(before);
    expect(result.present).toBe(1);
    expect(result.presentUnmatched).toBe(
      name === 'fresher' || name === 'staler' ? 0 : 1
    );
  });

  it('seeds from a fresher legacy single-slot copy and leaves that key alone', async () => {
    writeLegacySlot(
      storedCharacter('char-a', { revision: 7, playerName: ENVELOPE_MARK })
    );
    const legacyBefore = window.localStorage.getItem('rollkeeper-character');
    const entry = rosterEntryFor(
      storedCharacter('char-a', { revision: 3, playerName: ROSTER_MARK })
    );

    await ensureCharacterEnvelopes([entry], options);

    const seeded = readCharacterEnvelope('char-a')!;
    expect(seeded.character.playerName).toBe(ENVELOPE_MARK);
    expect(seeded.character.revision).toBe(7);
    expect(window.localStorage.getItem('rollkeeper-character')).toBe(
      legacyBefore
    );
  });

  it('skips entries without a usable roster blob', async () => {
    const good = rosterEntryFor(storedCharacter('char-ok'));
    const entries = [
      { id: 'no-blob' },
      { id: 'null-blob', characterData: null },
      { ...rosterEntryFor(storedCharacter('other-id')), id: 'wrong-id' },
      good,
    ];

    const result = await ensureCharacterEnvelopes(entries, options);

    expect(result.skippedInvalid).toEqual(['no-blob', 'null-blob', 'wrong-id']);
    expect(result.seeded).toEqual(['char-ok']);
    expect(Object.keys(snapshotLocalStorage())).toEqual([
      characterEnvelopeKey('char-ok'),
    ]);
  });

  it('is idempotent', async () => {
    const entries = [
      rosterEntryFor(storedCharacter('char-a')),
      rosterEntryFor(storedCharacter('char-b')),
    ];
    await ensureCharacterEnvelopes(entries, options);
    const after = snapshotLocalStorage();
    const setItem = vi.spyOn(Storage.prototype, 'setItem');

    const second = await ensureCharacterEnvelopes(entries, options);

    expect(second.seeded).toEqual([]);
    expect(second.present).toBe(2);
    expect(setItem).not.toHaveBeenCalled();
    expect(snapshotLocalStorage()).toEqual(after);
  });

  it.each([1, 2])(
    'stops the pass at a quota failure on envelope write %i without a quota warning',
    async failingWrite => {
      const entries = ['char-a', 'char-b', 'char-c'].map(id =>
        rosterEntryFor(storedCharacter(id))
      );
      writeRoster(entries);
      writeEnvelope(storedCharacter('char-z'));
      const before = snapshotLocalStorage();
      const onQuota = vi.fn();
      window.addEventListener(STORAGE_QUOTA_EVENT, onQuota);
      const realSetItem = Storage.prototype.setItem;
      let writes = 0;
      const setItem = vi
        .spyOn(Storage.prototype, 'setItem')
        .mockImplementation(function (this: Storage, key, value) {
          if (key.startsWith('rollkeeper-character:')) writes += 1;
          if (
            key.startsWith('rollkeeper-character:') &&
            writes === failingWrite
          ) {
            throw new DOMException('full', 'QuotaExceededError');
          }
          realSetItem.call(this, key, value);
        });

      const result = await ensureCharacterEnvelopes(entries, options);
      window.removeEventListener(STORAGE_QUOTA_EVENT, onQuota);

      expect(result.stopped).toBe('write-failed');
      expect(writes).toBe(failingWrite);
      // One headroom probe before each envelope write.
      expect(setItem).toHaveBeenCalledTimes(failingWrite * 2);
      expect(onQuota).not.toHaveBeenCalled();
      const after = snapshotLocalStorage();
      expect(after[PLAYER_STORAGE_KEY]).toBe(before[PLAYER_STORAGE_KEY]);
      expect(after[characterEnvelopeKey('char-z')]).toBe(
        before[characterEnvelopeKey('char-z')]
      );
      expect(result.seeded).toEqual(failingWrite === 1 ? [] : ['char-a']);
      expect(Object.keys(after).length).toBe(
        Object.keys(before).length + result.seeded.length
      );
    }
  );

  it('stops without removing anything when the read-back differs', async () => {
    const entries = ['char-a', 'char-b'].map(id =>
      rosterEntryFor(storedCharacter(id))
    );
    const realSetItem = Storage.prototype.setItem;
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(function (
      this: Storage,
      key
    ) {
      realSetItem.call(this, key, 'mangled');
    });
    const removeItem = vi.spyOn(Storage.prototype, 'removeItem');

    const result = await ensureCharacterEnvelopes(entries, options);

    expect(result.stopped).toBe('verify-failed');
    expect(result.seeded).toEqual([]);
    // Only the headroom probe is ever removed.
    expect(
      removeItem.mock.calls.filter(
        ([key]) => key !== ENVELOPE_HEADROOM_PROBE_KEY
      )
    ).toEqual([]);
    expect(window.localStorage.getItem(characterEnvelopeKey('char-b'))).toBe(
      null
    );
  });

  it('skips a character another tab is the writer for', async () => {
    const busy: ExclusiveCharacterRunner = async () => false;
    const entry = rosterEntryFor(storedCharacter('char-a'));

    const result = await ensureCharacterEnvelopes([entry], {
      runExclusive: busy,
    });

    expect(result.skippedBusy).toEqual(['char-a']);
    expect(snapshotLocalStorage()).toEqual({});
  });

  it('writes nothing without Web Locks by default', async () => {
    const entry = rosterEntryFor(storedCharacter('char-a'));

    const result = await ensureCharacterEnvelopes([entry]);

    expect(result.skippedBusy).toEqual(['char-a']);
    expect(snapshotLocalStorage()).toEqual({});
  });

  it('skips a character deleted before its turn under the lock', async () => {
    const entries = [
      rosterEntryFor(storedCharacter('char-a')),
      rosterEntryFor(storedCharacter('char-b')),
    ];
    setRetiredCharacterIds(new Set(['char-b']));

    const result = await ensureCharacterEnvelopes(entries, {
      ...options,
      isStillListed: id => id !== 'char-a',
    });

    expect(result.seeded).toEqual([]);
    expect(snapshotLocalStorage()).toEqual({});
  });

  it('changes nothing the stored-character reader returns', async () => {
    writeLegacySlot(storedCharacter('char-b', { revision: 8 }));
    const entries = [
      rosterEntryFor(storedCharacter('char-a', { revision: 2 })),
      rosterEntryFor(storedCharacter('char-b', { revision: 4 })),
    ];
    const before = entries.map(entry => readStoredCharacter(entry));

    await ensureCharacterEnvelopes(entries, options);

    expect(entries.map(entry => readStoredCharacter(entry))).toEqual(before);
  });

  it('writes envelopes that validate and classify like app-written ones', async () => {
    const entries = [rosterEntryFor(storedCharacter('char-a'))];
    await ensureCharacterEnvelopes(entries, options);
    const key = characterEnvelopeKey('char-a');
    const raw = window.localStorage.getItem(key)!;

    expect(validateLegacyEnvelope(key, raw).status).toBe('valid');
    expect(isGenericRestorePermitted(key, raw, 'legacy')).toBe(true);
    const backup = await captureDeviceBackup(new Map([[key, raw]]), {
      appVersion: 'test',
      runId: 'run',
      timestamp: SAVED_AT.toISOString(),
    });
    expect(backup.entries[0]?.classification).toBe('managed');
    expect(backup.validation).toMatchObject({
      validJsonCount: 1,
      malformedJsonCount: 0,
      futureVersionCount: 0,
    });
  });
});
