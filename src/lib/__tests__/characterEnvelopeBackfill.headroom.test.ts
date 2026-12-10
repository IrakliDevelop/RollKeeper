/**
 * The backfill writes a seed only after proving room for it plus a reserve,
 * so a background pass never takes the space the user's next save needs.
 * Storage here has a character budget (keys plus values).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  ENVELOPE_HEADROOM_PROBE_KEY,
  ENVELOPE_SEED_RESERVE_CHARS,
  ensureCharacterEnvelopes,
  serializeSeedEnvelope,
  type ExclusiveCharacterRunner,
} from '@/lib/characterEnvelopeBackfill';
import { characterEnvelopeKey } from '@/lib/characterCanonicalStorage';
import { captureDeviceBackup } from '@/lib/deviceRecovery';
import { STORAGE_QUOTA_EVENT } from '@/lib/safeStorage';
import {
  rosterEntryFor,
  snapshotLocalStorage,
  storedCharacter,
  writeEnvelope,
} from '@/test/storedCharacterFixtures';
import { PLAYER_STORAGE_KEY } from '@/utils/constants';
import type { PlayerCharacter } from '@/types/player';

const SAVED_AT = new Date('2026-12-01T10:00:00.000Z');
const free: ExclusiveCharacterRunner = async (_id, task) => {
  task();
  return true;
};
const options = { runExclusive: free, now: () => SAVED_AT };

function usedChars(except?: string): number {
  let used = 0;
  for (let i = 0; i < window.localStorage.length; i++) {
    const key = window.localStorage.key(i)!;
    if (key !== except)
      used += key.length + window.localStorage.getItem(key)!.length;
  }
  return used;
}

/** Refuses any write that would take storage past `budget` characters. */
function limitStorageTo(budget: number) {
  const realSetItem = Storage.prototype.setItem;
  return vi.spyOn(Storage.prototype, 'setItem').mockImplementation(function (
    this: Storage,
    key,
    value
  ) {
    if (usedChars(key) + key.length + String(value).length > budget) {
      throw new DOMException('full', 'QuotaExceededError');
    }
    realSetItem.call(this, key, value);
  });
}

/** Characters a seed for this entry takes (key and value). */
function seedChars(entry: PlayerCharacter): number {
  return (
    characterEnvelopeKey(entry.id).length +
    serializeSeedEnvelope(entry.characterData, SAVED_AT).length
  );
}

function writeRoster(entries: PlayerCharacter[]): void {
  window.localStorage.setItem(
    PLAYER_STORAGE_KEY,
    JSON.stringify({
      state: { characters: entries, characterTombstones: {} },
      version: 1,
    })
  );
}

describe('ensureCharacterEnvelopes headroom', () => {
  const onQuota = vi.fn();

  beforeEach(() => {
    window.localStorage.clear();
    onQuota.mockClear();
    window.addEventListener(STORAGE_QUOTA_EVENT, onQuota);
  });

  afterEach(() => {
    window.removeEventListener(STORAGE_QUOTA_EVENT, onQuota);
    vi.restoreAllMocks();
    window.localStorage.clear();
  });

  it('seeds nothing when there is room for the seed but not the reserve', async () => {
    const entries = [rosterEntryFor(storedCharacter('char-a'))];
    writeRoster(entries);
    writeEnvelope(storedCharacter('char-z'));
    const before = snapshotLocalStorage();
    limitStorageTo(
      usedChars() + seedChars(entries[0]!) + ENVELOPE_SEED_RESERVE_CHARS - 1
    );

    const result = await ensureCharacterEnvelopes(entries, options);

    expect(result.stopped).toBe('no-headroom');
    expect(result.seeded).toEqual([]);
    expect(snapshotLocalStorage()).toEqual(before);
    expect(onQuota).not.toHaveBeenCalled();
  });

  it('seeds both when there is room for both seeds and the reserve', async () => {
    const entries = ['char-a', 'char-b'].map(id =>
      rosterEntryFor(storedCharacter(id))
    );
    writeRoster(entries);
    limitStorageTo(
      usedChars() +
        seedChars(entries[0]!) +
        seedChars(entries[1]!) +
        ENVELOPE_SEED_RESERVE_CHARS
    );

    const result = await ensureCharacterEnvelopes(entries, options);

    expect(result.stopped).toBeNull();
    expect(result.seeded).toEqual(['char-a', 'char-b']);
    expect(window.localStorage.getItem(ENVELOPE_HEADROOM_PROBE_KEY)).toBeNull();
    expect(onQuota).not.toHaveBeenCalled();
  });

  it('stops before the second seed when only the first fits with the reserve', async () => {
    const entries = ['char-a', 'char-b'].map(id =>
      rosterEntryFor(storedCharacter(id))
    );
    writeRoster(entries);
    limitStorageTo(
      usedChars() +
        seedChars(entries[0]!) +
        seedChars(entries[1]!) +
        ENVELOPE_SEED_RESERVE_CHARS -
        1
    );

    const result = await ensureCharacterEnvelopes(entries, options);

    expect(result.stopped).toBe('no-headroom');
    expect(result.seeded).toEqual(['char-a']);
    expect(window.localStorage.getItem(characterEnvelopeKey('char-b'))).toBe(
      null
    );
    expect(window.localStorage.getItem(ENVELOPE_HEADROOM_PROBE_KEY)).toBeNull();
  });

  it('removes the probe when its first removal throws', async () => {
    const realRemoveItem = Storage.prototype.removeItem;
    let failed = false;
    vi.spyOn(Storage.prototype, 'removeItem').mockImplementation(function (
      this: Storage,
      key
    ) {
      if (key === ENVELOPE_HEADROOM_PROBE_KEY && !failed) {
        failed = true;
        throw new Error('refused');
      }
      realRemoveItem.call(this, key);
    });

    const result = await ensureCharacterEnvelopes(
      [rosterEntryFor(storedCharacter('char-a'))],
      options
    );

    expect(result.seeded).toEqual(['char-a']);
    expect(window.localStorage.getItem(ENVELOPE_HEADROOM_PROBE_KEY)).toBeNull();
  });

  it('writes no seed when the probe cannot be removed', async () => {
    vi.spyOn(Storage.prototype, 'removeItem').mockImplementation(() => {
      throw new Error('refused');
    });

    const result = await ensureCharacterEnvelopes(
      [rosterEntryFor(storedCharacter('char-a'))],
      options
    );

    expect(result.stopped).toBe('no-headroom');
    expect(result.seeded).toEqual([]);
    expect(window.localStorage.getItem(characterEnvelopeKey('char-a'))).toBe(
      null
    );
    expect(onQuota).not.toHaveBeenCalled();
  });

  it('does not probe when nothing is missing', async () => {
    const character = storedCharacter('char-a');
    writeEnvelope(character);
    const setItem = vi.spyOn(Storage.prototype, 'setItem');
    const getItem = vi.spyOn(Storage.prototype, 'getItem');

    await ensureCharacterEnvelopes([rosterEntryFor(character)], options);

    expect(setItem).not.toHaveBeenCalled();
    expect(getItem).toHaveBeenCalledTimes(1);
  });

  it('uses a probe key device backups do not capture', async () => {
    const backup = await captureDeviceBackup(
      new Map([[ENVELOPE_HEADROOM_PROBE_KEY, '0']]),
      { appVersion: 'test', runId: 'run', timestamp: SAVED_AT.toISOString() }
    );

    expect(backup.entries).toEqual([]);
    expect(ENVELOPE_HEADROOM_PROBE_KEY.includes('rollkeeper')).toBe(false);
  });
});

describe('a probe left by an interrupted pass', () => {
  afterEach(() => window.localStorage.clear());

  it('is removed when the lifecycle starts', async () => {
    window.localStorage.setItem(ENVELOPE_HEADROOM_PROBE_KEY, '000');
    const { startCharacterEnvelopeLifecycle } = await import(
      '@/store/characterEnvelopeLifecycle'
    );

    const stop = startCharacterEnvelopeLifecycle({
      runExclusive: async () => false,
    });
    stop();

    expect(window.localStorage.getItem(ENVELOPE_HEADROOM_PROBE_KEY)).toBeNull();
  });
});
